package com.kaapyapp.loclog

import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.kaapyapp.BuildConfig
import com.kaapyapp.specs.NativeKaapyLocSpec

/**
 * Writes location-flow diagnostics to logcat under "KaapyLoc", in debug builds only.
 * The JS caller (src/services/locationLog.ts) only sends provider, accuracy, timing
 * and error codes, never coordinates.
 */
class KaapyLocModule(reactContext: ReactApplicationContext) : NativeKaapyLocSpec(reactContext) {

  override fun debug(message: String) {
    if (BuildConfig.DEBUG) Log.d(TAG, message)
  }

  companion object {
    const val NAME = NativeKaapyLocSpec.NAME
    private const val TAG = "KaapyLoc"
  }
}
