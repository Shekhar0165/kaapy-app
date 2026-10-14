package com.kaapyapp.sms

import android.Manifest
import android.app.Activity
import android.app.AppOpsManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.Settings
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.kaapyapp.BuildConfig
import com.kaapyapp.specs.NativeKaapySmsSpec
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Sends a ledger notification SMS from a specific SIM subscription.
 *
 * Privacy: the phone number and message text are never logged or stored.
 * Debug builds log diagnostics under the tag "KaapySms" (codes, ids, SDK level).
 */
class KaapySmsModule(reactContext: ReactApplicationContext) : NativeKaapySmsSpec(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())
  // SmsManager calls go through binder; keep them off both the JS and the UI thread.
  private val sender = Executors.newSingleThreadExecutor()

  override fun sendSms(
    phone: String,
    text: String,
    requestId: String,
    subscriptionId: Double,
    promise: Promise,
  ) {
    sender.execute { send(phone, text, requestId, subscriptionId.toInt(), promise) }
  }

  private fun send(phone: String, text: String, requestId: String, requestedSubId: Int, promise: Promise) {
    val context = reactApplicationContext.applicationContext
    val settled = AtomicBoolean(false)
    fun resolve(result: String, errorCode: Int) {
      if (!settled.compareAndSet(false, true)) return
      debug("result=$result errorCode=$errorCode")
      promise.resolve(
        Arguments.createMap().apply {
          putString("result", result)
          putInt("errorCode", errorCode)
        },
      )
    }

    val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) ==
      PackageManager.PERMISSION_GRANTED
    val appOpMode = sendSmsAppOpMode(context)
    debug("sdk=${Build.VERSION.SDK_INT} sendSmsGranted=$granted appOp=$appOpMode requestedSubId=$requestedSubId")

    if (!granted) return resolve(PERMISSION_DENIED, CODE_NOT_GRANTED)
    // Granted in settings but switched off for this app (Xiaomi/Oppo "Send SMS"
    // toggle, or a system restriction on side-loaded apps).
    if (appOpMode != AppOpsManager.MODE_ALLOWED && appOpMode != AppOpsManager.MODE_DEFAULT) {
      return resolve(PERMISSION_DENIED, CODE_BLOCKED_BY_SYSTEM)
    }
    if (Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0) {
      return resolve(RADIO_OFF, CODE_AIRPLANE_MODE)
    }

    val subId = if (requestedSubId >= 0) requestedSubId else SubscriptionManager.getDefaultSmsSubscriptionId()
    if (subId == SubscriptionManager.INVALID_SUBSCRIPTION_ID || subId < 0) {
      // E.g. "Ask every time" with no SIM chosen in Kaapy.
      return resolve(SIM_NOT_READY, CODE_NO_SUBSCRIPTION)
    }

    val telephony = context.getSystemService(TelephonyManager::class.java)?.createForSubscriptionId(subId)
    val simState = telephony?.simState ?: TelephonyManager.SIM_STATE_UNKNOWN
    // getSlotIndex exists only on Android 10+ (minSdk is 24): diagnostics only.
    val slot = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) SubscriptionManager.getSlotIndex(subId) else -1
    debug("subId=$subId slot=$slot simState=$simState")
    when (simState) {
      TelephonyManager.SIM_STATE_READY -> Unit
      TelephonyManager.SIM_STATE_ABSENT -> return resolve(NO_SIM, CODE_NO_SIM)
      else -> return resolve(SIM_NOT_READY, CODE_SIM_NOT_READY)
    }

    val smsManager = smsManagerFor(context, subId) ?: return resolve(SIM_NOT_READY, CODE_NO_SUBSCRIPTION)
    val parts = smsManager.divideMessage(text)
    if (parts.isEmpty()) return resolve(GENERIC_FAILURE, CODE_UNEXPECTED)
    debug("parts=${parts.size}")

    val token = UUID.randomUUID().toString()
    val sentAction = "${context.packageName}.KAAPY_SMS_SENT.$token"
    val deliveredAction = "${context.packageName}.KAAPY_SMS_DELIVERED.$token"
    val sentRemaining = AtomicInteger(parts.size)
    val deliveredRemaining = AtomicInteger(parts.size)
    var firstFailure: Pair<String, Int>? = null

    lateinit var sentReceiver: BroadcastReceiver
    lateinit var deliveredReceiver: BroadcastReceiver
    lateinit var timeout: Runnable

    fun finish(result: String, errorCode: Int) {
      if (settled.get()) return
      mainHandler.removeCallbacks(timeout)
      // Unregistered only now: after the last part's result, or the timeout.
      safeUnregister(context, sentReceiver)
      resolve(result, errorCode)
    }

    sentReceiver = object : BroadcastReceiver() {
      override fun onReceive(receiverContext: Context, intent: Intent) {
        val part = intent.getIntExtra(EXTRA_PART, -1)
        // Telephony adds the modem (RIL) error code here when the intent is mutable.
        val rilError = intent.getIntExtra("errorCode", -1)
        debug("part=$part resultCode=$resultCode rilErrorCode=$rilError")
        if (resultCode != Activity.RESULT_OK && firstFailure == null) {
          firstFailure = mapResultCode(resultCode) to resultCode.coerceIn(0, 999)
        }
        if (sentRemaining.decrementAndGet() <= 0) {
          val failure = firstFailure
          if (failure == null) finish(SENT, 0) else finish(failure.first, failure.second)
        }
      }
    }

    deliveredReceiver = object : BroadcastReceiver() {
      override fun onReceive(receiverContext: Context, intent: Intent) {
        debug("delivery part=${intent.getIntExtra(EXTRA_PART, -1)} resultCode=$resultCode")
        if (resultCode != Activity.RESULT_OK) return
        if (deliveredRemaining.decrementAndGet() <= 0) {
          safeUnregister(context, this)
          reactApplicationContext.emitDeviceEvent(
            DELIVERED_EVENT,
            Arguments.createMap().apply { putString("requestId", requestId) },
          )
        }
      }
    }

    timeout = Runnable { finish(TIMEOUT, CODE_TIMEOUT) }

    // Not exported: only intents from this app's own PendingIntents arrive here.
    ContextCompat.registerReceiver(context, sentReceiver, IntentFilter(sentAction), ContextCompat.RECEIVER_NOT_EXPORTED)
    ContextCompat.registerReceiver(
      context, deliveredReceiver, IntentFilter(deliveredAction), ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    mainHandler.postDelayed({ safeUnregister(context, deliveredReceiver) }, DELIVERY_WAIT_MS)
    mainHandler.postDelayed(timeout, SEND_TIMEOUT_MS)

    // Mutable so telephony can attach the "errorCode" (RIL) extra; safe because
    // the intent is package-scoped (explicit) and one-shot. FLAG_IMMUTABLE would
    // silently drop that extra. Android 12+ requires the flag to be explicit.
    val mutability = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    val flags = PendingIntent.FLAG_ONE_SHOT or mutability
    // One sent and one delivery intent per part: the lists match parts.size exactly.
    val sentIntents = ArrayList<PendingIntent>(parts.size)
    val deliveredIntents = ArrayList<PendingIntent>(parts.size)
    for (index in parts.indices) {
      sentIntents += PendingIntent.getBroadcast(
        context, requestCode(token, index, 0),
        Intent(sentAction).setPackage(context.packageName).putExtra(EXTRA_PART, index), flags,
      )
      deliveredIntents += PendingIntent.getBroadcast(
        context, requestCode(token, index, 1),
        Intent(deliveredAction).setPackage(context.packageName).putExtra(EXTRA_PART, index), flags,
      )
    }

    try {
      if (parts.size == 1) {
        smsManager.sendTextMessage(phone, null, parts[0], sentIntents[0], deliveredIntents[0])
      } else {
        smsManager.sendMultipartTextMessage(phone, null, parts, sentIntents, deliveredIntents)
      }
      debug("handed to telephony")
    } catch (error: SecurityException) {
      debug("SecurityException while sending")
      safeUnregister(context, deliveredReceiver)
      finish(PERMISSION_DENIED, CODE_BLOCKED_BY_SYSTEM)
    } catch (error: IllegalArgumentException) {
      debug("IllegalArgumentException while sending")
      safeUnregister(context, deliveredReceiver)
      finish(INVALID_NUMBER, CODE_INVALID_NUMBER)
    } catch (error: Exception) {
      debug("${error.javaClass.simpleName} while sending")
      safeUnregister(context, deliveredReceiver)
      finish(GENERIC_FAILURE, CODE_UNEXPECTED)
    }
  }

  override fun getActiveSims(promise: Promise) {
    val context = reactApplicationContext.applicationContext
    val result = Arguments.createMap()
    val sims = Arguments.createArray()
    var canList = false

    val phoneStateGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) ==
      PackageManager.PERMISSION_GRANTED
    if (phoneStateGranted) {
      try {
        val manager = context.getSystemService(SubscriptionManager::class.java)
        val active = manager?.activeSubscriptionInfoList.orEmpty().sortedBy { it.simSlotIndex }
        for (info in active) {
          sims.pushMap(
            Arguments.createMap().apply {
              putInt("subscriptionId", info.subscriptionId)
              putInt("slotIndex", info.simSlotIndex)
              putString("carrierName", info.carrierName?.toString().orEmpty())
            },
          )
        }
        canList = true
        debug("activeSims=${active.size}")
      } catch (error: SecurityException) {
        debug("SecurityException listing SIMs")
      }
    }

    result.putBoolean("canList", canList)
    result.putArray("sims", sims)
    result.putInt("defaultSmsSubscriptionId", SubscriptionManager.getDefaultSmsSubscriptionId())
    promise.resolve(result)
  }

  // Required by NativeEventEmitter; events go out through emitDeviceEvent.
  override fun addListener(eventName: String) = Unit

  override fun removeListeners(count: Double) = Unit

  /** Always an explicit subscription; never SmsManager.getDefault(). */
  @Suppress("DEPRECATION")
  private fun smsManagerFor(context: Context, subId: Int): SmsManager? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      context.getSystemService(SmsManager::class.java)?.createForSubscriptionId(subId)
    } else {
      SmsManager.getSmsManagerForSubscriptionId(subId)
    }

  /** AppOps state of "send SMS" for this app (Xiaomi and others gate it separately). */
  @Suppress("DEPRECATION")
  private fun sendSmsAppOpMode(context: Context): Int = try {
    val appOps = context.getSystemService(AppOpsManager::class.java)
    if (appOps == null) {
      AppOpsManager.MODE_DEFAULT
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(OP_SEND_SMS, Process.myUid(), context.packageName)
    } else {
      appOps.checkOpNoThrow(OP_SEND_SMS, Process.myUid(), context.packageName)
    }
  } catch (error: Exception) {
    AppOpsManager.MODE_DEFAULT
  }

  /** Every SmsManager result code mapped to a backend value; unknown codes stay generic. */
  private fun mapResultCode(code: Int): String = when (code) {
    // RESULT_ERROR_RADIO_OFF, RESULT_RADIO_NOT_AVAILABLE, RIL_RADIO_NOT_AVAILABLE, RIL_INVALID_MODEM_STATE
    2, 9, 100, 115 -> RADIO_OFF
    // NO_SERVICE, NETWORK_REJECT, NETWORK_ERROR, RIL_NETWORK_REJECT, RIL_NETWORK_ERR,
    // RIL_NETWORK_NOT_READY, RIL_ACCESS_BARRED, RIL_NO_NETWORK_FOUND
    4, 10, 17, 102, 112, 116, 122, 135 -> NO_SERVICE
    // LIMIT_EXCEEDED, RIL_REQUEST_RATE_LIMITED
    5, 106 -> LIMIT_EXCEEDED
    // FDN_CHECK_FAILURE, SHORT_CODE_NOT_ALLOWED, SHORT_CODE_NEVER_ALLOWED, INVALID_ARGUMENTS,
    // RIL_INVALID_ARGUMENTS
    6, 7, 8, 11, 104 -> INVALID_NUMBER
    // INVALID_STATE, RIL_INVALID_STATE, RIL_SUBSCRIPTION_NOT_AVAILABLE, RIL_SIM_ERROR,
    // RIL_INVALID_SIM_STATE, RIL_SIM_BUSY, RIL_NO_SUBSCRIPTION, RIL_SIM_PIN2, RIL_SIM_PUK2
    12, 103, 126, 127, 128, 129, 130, 132, 134 -> SIM_NOT_READY
    // RIL_SIM_ABSENT
    120 -> NO_SIM
    // USER_NOT_ALLOWED, OPERATION_NOT_ALLOWED, RIL_OPERATION_NOT_ALLOWED, NO_DEFAULT_SMS_APP
    20, 32, 33, 117 -> PERMISSION_DENIED
    // GENERIC_FAILURE (1), NULL_PDU, encoding/format/SMSC/modem/system/internal errors,
    // retries exhausted, cancelled, blocked during emergency or a call, Bluetooth, and
    // anything unknown: generic, with the numeric code kept.
    else -> GENERIC_FAILURE
  }

  private fun requestCode(token: String, index: Int, kind: Int): Int =
    (token.hashCode() * 31 + index) * 2 + kind

  private fun safeUnregister(context: Context, receiver: BroadcastReceiver) {
    try {
      context.unregisterReceiver(receiver)
    } catch (error: IllegalArgumentException) {
      // Already unregistered.
    }
  }

  private fun debug(message: String) {
    if (BuildConfig.DEBUG) Log.d(TAG, message)
  }

  companion object {
    const val NAME = NativeKaapySmsSpec.NAME
    const val DELIVERED_EVENT = "KaapySmsDelivered"
    private const val TAG = "KaapySms"
    private const val EXTRA_PART = "kaapy_part"
    private const val OP_SEND_SMS = "android:send_sms"

    private const val SEND_TIMEOUT_MS = 60_000L
    private const val DELIVERY_WAIT_MS = 10 * 60_000L

    private const val SENT = "sent"
    private const val NO_SIM = "no_sim"
    private const val PERMISSION_DENIED = "permission_denied"
    private const val NO_SERVICE = "no_service"
    private const val RADIO_OFF = "radio_off"
    private const val GENERIC_FAILURE = "generic_failure"
    private const val TIMEOUT = "timeout"
    private const val LIMIT_EXCEEDED = "limit_exceeded"
    private const val INVALID_NUMBER = "invalid_number"
    private const val SIM_NOT_READY = "sim_not_ready"

    // Kaapy's own codes for checks made before Android was asked (900-999).
    private const val CODE_NOT_GRANTED = 900
    private const val CODE_INVALID_NUMBER = 901
    private const val CODE_BLOCKED_BY_SYSTEM = 902
    private const val CODE_NO_SUBSCRIPTION = 903
    private const val CODE_UNEXPECTED = 904
    private const val CODE_TIMEOUT = 905
    private const val CODE_SIM_NOT_READY = 906
    private const val CODE_NO_SIM = 907
    private const val CODE_AIRPLANE_MODE = 908
  }
}
