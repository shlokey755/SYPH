package expo.modules.syphcallservice

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.util.Log

/**
 * Where a chat in the SYPH icon's long-press menu lands (see [ChatShortcuts]). It is never drawn: it hands the chat's link to
 * SYPH's main screen and closes.
 *
 * Why not point the menu entries at the main screen directly: the main screen is not always the same Android component.
 * Switching the app icon (a theme or colour change, see services/appIconService.ts) enables one "alias" of the main screen and
 * DISABLES the one that was enabled before, which at first is the main screen itself. An entry that names the disabled one
 * opens nothing, and an entry published before the switch keeps naming it. This screen is a component of its own that is never
 * switched, and it looks up which entry point is the enabled one at the moment of the tap.
 *
 * The link is passed on as an ordinary "open this link" intent, so SYPH handles it exactly like a link from outside the app:
 * a running SYPH receives it (the main screen is singleTask) and a closed one starts with it.
 *
 * Not yet verified on a device.
 */
class ChatShortcutActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    openChat(intent)
    finish()
  }

  private fun openChat(incoming: Intent?) {
    val link = incoming?.data
    val launcher = launcherComponent()
    val open =
      if (link != null) {
        Intent(Intent.ACTION_VIEW, link).setComponent(launcher)
      } else {
        // Nothing to open: just bring SYPH forward.
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(launcher)
      }
    // Same flags as for a link into the app: no "clear task", so a running SYPH keeps its screens and just gets the link.
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    try {
      startActivity(open)
    } catch (error: Exception) {
      Log.w(TAG, "Could not open SYPH from a chat shortcut", error)
    }
  }

  /** The entry point of SYPH that is enabled right now: the main screen, or the alias that the current app icon switched on. */
  private fun launcherComponent(): ComponentName =
    packageManager.getLaunchIntentForPackage(packageName)?.component
      ?: ComponentName(packageName, "$packageName.MainActivity")

  private companion object {
    const val TAG = "SyphChatShortcuts"
  }
}
