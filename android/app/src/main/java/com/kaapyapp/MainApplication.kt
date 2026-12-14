package com.kaapyapp

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.kaapyapp.loclog.KaapyLocPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // App-local native modules (not autolinked).
          add(KaapyLocPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    createLedgerChannel()
    loadReactNative(this)
  }

  /** The channel customer khata pushes arrive on (Android 8+ needs one to show them). */
  private fun createLedgerChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel =
      NotificationChannel(
        "ledger",
        getString(R.string.ledger_channel_name),
        NotificationManager.IMPORTANCE_HIGH,
      )
    channel.description = getString(R.string.ledger_channel_description)
    getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
  }
}
