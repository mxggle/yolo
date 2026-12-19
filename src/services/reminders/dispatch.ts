/**
 * Getting a reminder out of the app and in front of the user.
 *
 * The rule that shapes this file: **one alert per moment**. Four tasks coming
 * due in the same tick produce one message ("4 tasks need you"), not four —
 * which is what turned the old bottom-right corner into a stack. Detail for
 * the individual reminders lives in the inbox, one click away.
 *
 * On desktop, Tauri's notification plugin forwards only title/body to the OS
 * (`actionTypeId` is a mobile-only field there), so a banner cannot carry
 * buttons. We don't pretend otherwise: the banner's job is to *summon*, and
 * clicking it opens Yolo with the reminder's inbox already up and the reminder
 * ringed — which is one gesture, not a hunt.
 */
import { showStyledNotification } from "../../notify/notifyCenter";
import { useReminderStore } from "../../stores/reminderStore";
import { buildReminderActions } from "./actions";
import type { Reminder, ReminderChannel } from "./types";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Whether the user is looking at Yolo right now. */
export function appIsFocused(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.visibilityState === "visible" && document.hasFocus();
}

/** Bring the main window forward, reusing the tray's "Show" path on desktop. */
export async function focusAppWindow(): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("focus_main_window");
      return;
    } catch (error) {
      console.warn("focus_main_window failed, falling back", error);
    }
  }

  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const currentWindow = getCurrentWindow();
    await currentWindow.show();
    await currentWindow.unminimize();
    await currentWindow.setFocus();
  } catch {
    window.focus();
  }
}

/** What a batch of reminders says when it has to fit in one line. */
export function summarize(batch: Reminder[]): { title: string; body: string } {
  if (batch.length === 1) {
    const [only] = batch;
    return { title: `${only.title} · ${only.taskTitle}`, body: only.body };
  }

  const names = batch.map((reminder) => reminder.taskTitle);
  const shown = names.slice(0, 2).join(", ");
  const rest = names.length - 2;
  return {
    title: `${batch.length} tasks need you`,
    body: rest > 0 ? `${shown} and ${rest} more.` : `${shown}.`
  };
}

async function sendBanner(title: string, body: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { isPermissionGranted, sendNotification } = await import(
        "@tauri-apps/plugin-notification"
      );
      // `sendNotification` silently no-ops without permission, which reads as
      // "the reminder just didn't happen" — the exact failure we're fixing.
      if (!(await isPermissionGranted())) {
        console.warn("Reminder banner skipped: OS notification permission not granted");
        return;
      }
      sendNotification({ title, body });
    } catch (error) {
      console.warn("Reminder banner could not be sent", error);
    }
    return;
  }

  if (!("Notification" in window) || window.Notification.permission !== "granted") {
    return;
  }
  try {
    const notification = new window.Notification(title, {
      body,
      tag: "yolo-reminders",
      requireInteraction: true
    });
    notification.onclick = () => {
      notification.close();
      void openReminderInbox();
    };
  } catch (error) {
    console.warn("Reminder banner could not be sent", error);
  }
}

/**
 * The banner's click target: raise the window and open the inbox, so the
 * actions the banner could not carry are one gesture away.
 */
export async function openReminderInbox(focusId?: string): Promise<void> {
  const store = useReminderStore.getState();
  if (focusId) {
    store.focusReminder(focusId);
  }
  store.setInboxOpen(true);
  await focusAppWindow();
}

export type DispatchResult = { channel: ReminderChannel; alertedIds: string[] };

export type DispatchOptions = {
  /**
   * Send the OS banner even though Yolo is in front. Only the Settings preview
   * uses this — a real reminder skips the banner when the user is already
   * looking at the card that says the same thing.
   */
  force?: boolean;
};

/**
 * Deliver one coalesced alert for `batch` at `channel`. `silent` writes
 * nothing outside the app — the inbox badge is the whole notification, which
 * is the right volume for "you're already looking at the running timer".
 */
export async function dispatchReminders(
  batch: Reminder[],
  channel: ReminderChannel,
  options: DispatchOptions = {}
): Promise<DispatchResult> {
  const alertedIds = batch.map((reminder) => reminder.id);
  if (batch.length === 0 || channel === "silent") {
    return { channel: "silent", alertedIds };
  }

  const { title, body } = summarize(batch);

  if (channel === "alert") {
    // A full-screen takeover can carry real buttons, so a single reminder gets
    // its own actions there. A batch gets one way in: open the inbox.
    const actions =
      batch.length === 1
        ? buildReminderActions(batch[0])
            // The window draws its own Dismiss, so a reminder whose only
            // action *is* dismiss (an unknown task, the Settings preview)
            // would otherwise show the button twice.
            .filter((action) => action.id !== "dismiss")
            .slice(0, 3)
            .map((action) => ({
              label: action.label,
              variant: action.variant,
              onClick: action.run
            }))
        : [
            {
              label: "Review reminders",
              variant: "primary" as const,
              onClick: () => void openReminderInbox()
            }
          ];

    try {
      await showStyledNotification("fullscreen", { kind: "info", title, description: body, actions });
      return { channel, alertedIds };
    } catch (error) {
      console.warn("Full-screen reminder failed; falling back to a banner", error);
    }
  }

  // `banner`, and the fall-through when a full-screen window cannot be shown.
  // Skip the OS banner when Yolo is already in front — the alert card in the
  // corner is saying the same thing, and two of them is the double-alerting
  // that made the old system feel noisy.
  if (options.force || !appIsFocused()) {
    await sendBanner(title, body);
  }
  return { channel: "banner", alertedIds };
}

/**
 * A sample reminder on the chosen channel, for the Settings preview. It goes
 * through the same dispatch path as a real one — the point of a preview is to
 * show what will actually happen, including whether the OS is letting banners
 * through at all.
 */
export async function previewReminder(channel: ReminderChannel): Promise<void> {
  const now = Date.now();
  await dispatchReminders(
    [
      {
        id: "preview",
        kind: "start",
        taskId: "__preview__",
        dateKey: "",
        taskTitle: "Draft the quarterly review",
        title: "Ready to start",
        body: "Planned for 14:00.",
        dueAt: now,
        createdAt: now,
        lastAlertedAt: 0,
        nudges: 0,
        poppedAt: 0,
        holdUntil: 0,
        seen: false
      }
    ],
    channel,
    { force: true }
  );
}
