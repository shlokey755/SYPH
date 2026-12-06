package expo.modules.syphcallservice

import android.util.Log

/**
 * Lets react-native-webrtc share the phone's screen.
 *
 * Android only hands over the screen to an app that already runs a foreground service of type mediaProjection. The WebRTC library
 * has that service (MediaProjectionService, declared in its own manifest) but starts it only when its option
 * `enableMediaProjectionService` is true, and that has to be set before the first capture. This module cannot depend on the
 * library at build time (it would have to name it in build.gradle, and Expo links the two separately), so the option is set by
 * name. If the library is missing or has changed, this returns false and JavaScript reports "screen sharing is not available".
 */
object ScreenCaptureSupport {
  private const val TAG = "SyphScreenCapture"

  fun enable(): Boolean {
    return try {
      val options = Class.forName("com.oney.WebRTCModule.WebRTCModuleOptions")
      val instance = options.getMethod("getInstance").invoke(null)
      options.getField("enableMediaProjectionService").setBoolean(instance, true)
      true
    } catch (error: Throwable) {
      Log.w(TAG, "Could not enable the media projection service", error)
      false
    }
  }
}
