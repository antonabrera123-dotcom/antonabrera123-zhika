# Waybill Scanner

This is a browser-based waybill scanner that:

- accepts scanned input from a keyboard wedge or manual entry,
- classifies the courier using your verification rules,
- plays a courier-specific alert sound,
- detects duplicates,
- stores scans locally when offline,
- lets each employee pick or type their name before scanning,
- creates timestamped pending/log files on sync, and
- uploads rows into Google Sheets automatically every 10 minutes when online, plus whenever you click `Sync & export`.

## Files

- `index.html` and `app.js` are the scanner UI and offline queue/export logic.
- `styles.css` handles the layout and visual treatment.
- `google-apps-script/Code.gs` is the Google Sheets write endpoint.

## Google Sheets setup

1. Open the sheet at `1nkGrMCplQca0-wMlI6ZE3f6UM_Kxu_THbLRyXivBnEc`.
2. In Google Apps Script, create a new script and paste `google-apps-script/Code.gs`.
3. Deploy it as a web app.
4. Set access so the app can write to the sheet.
5. Copy the deployed web app URL into the app's `Sync settings` dialog.

The app keeps pending scans in local browser storage while offline. When you click `Sync & export`, it downloads two timestamped Notepad-friendly text files:

- `waybill-pending-YYYY-MM-DD_HH-mm-ss.txt`
- `waybill-logs-YYYY-MM-DD_HH-mm-ss.txt`

If the browser is online and the Apps Script URL is set, it uploads pending scans automatically every 10 minutes and also when you click `Sync & export`.

Each file is tab-separated so it opens cleanly in Notepad and still matches the sheet columns:

- `Saved At`
- `Employee Name`
- `Waybill`
- `Courier`
- `Scanned At`
- `Source`
- `Status`

## Notes

- Duplicate detection happens locally first, then again on the sheet side during sync.
- The courier alerts use browser speech plus tone cues where supported.
- If you want, I can also turn this into a nicer PWA shell or add camera-based scanning next.
