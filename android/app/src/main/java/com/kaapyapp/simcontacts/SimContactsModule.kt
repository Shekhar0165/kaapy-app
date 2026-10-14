package com.kaapyapp.simcontacts

import android.net.Uri
import android.telephony.SubscriptionManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.kaapyapp.specs.NativeSimContactsSpec

/**
 * Reads the SIM phonebook (ADN records) through the telephony "icc" provider.
 *
 * Privacy: records are only returned to the app's JS; nothing is logged or stored.
 * Requires READ_CONTACTS, which the app requests before calling this.
 */
class SimContactsModule(reactContext: ReactApplicationContext) :
  NativeSimContactsSpec(reactContext) {

  override fun getSimContacts(promise: Promise) {
    // Content-provider queries can be slow on some SIMs; keep them off the JS thread.
    Thread {
      try {
        val seen = HashSet<String>()
        val result = Arguments.createArray()
        for (uri in candidateUris()) {
          readAdn(uri) { name, number ->
            if (seen.add("$name|$number")) {
              result.pushMap(
                Arguments.createMap().apply {
                  putString("name", name)
                  putString("number", number)
                },
              )
            }
          }
        }
        promise.resolve(result)
      } catch (error: SecurityException) {
        promise.reject("E_PERMISSION", "Contacts permission is required to read SIM contacts")
      }
    }.start()
  }

  /** The default SIM, plus per-subscription URIs for dual-SIM phones (no extra permission needed). */
  private fun candidateUris(): List<Uri> {
    val subscriptionIds = linkedSetOf(
      SubscriptionManager.getDefaultSubscriptionId(),
      SubscriptionManager.getDefaultVoiceSubscriptionId(),
      SubscriptionManager.getDefaultSmsSubscriptionId(),
    ).filter { it != SubscriptionManager.INVALID_SUBSCRIPTION_ID }

    return listOf(Uri.parse("content://icc/adn")) +
      subscriptionIds.map { Uri.parse("content://icc/adn/subId/$it") }
  }

  private fun readAdn(uri: Uri, onRecord: (name: String, number: String) -> Unit) {
    try {
      reactApplicationContext.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
        val nameColumn = cursor.getColumnIndex("name")
        val numberColumn = cursor.getColumnIndex("number")
        if (numberColumn < 0) return
        while (cursor.moveToNext()) {
          val number = cursor.getString(numberColumn)?.trim().orEmpty()
          if (number.isEmpty()) continue
          val name = if (nameColumn >= 0) cursor.getString(nameColumn)?.trim().orEmpty() else ""
          onRecord(name, number)
        }
      }
    } catch (error: SecurityException) {
      throw error
    } catch (error: Exception) {
      // No SIM, no ADN provider (emulators, some OEMs) or a busy SIM: treat as empty.
    }
  }

  companion object {
    const val NAME = NativeSimContactsSpec.NAME
  }
}
