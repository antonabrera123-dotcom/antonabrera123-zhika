const SPREADSHEET_ID = "1nkGrMCplQca0-wMlI6ZE3f6UM_Kxu_THbLRyXivBnEc";
const SHEET_NAME = "Sheet1";

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || "{}");
    const result = appendWaybill(payload);
    return jsonResponse({ ok: true, ...result });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message });
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};

  if (params.waybill) {
    const result = appendWaybill(params);
    return responseFor(params.callback, { ok: true, ...result });
  }

  return responseFor(params.callback, { ok: true, service: "waybill-scanner" });
}

function appendWaybill(payload) {
  if (!payload || !payload.waybill) {
    throw new Error("Missing waybill");
  }

  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.getSheets()[0] || spreadsheet.insertSheet(SHEET_NAME);
  ensureHeaderRow(sheet);

  const waybill = String(payload.waybill).trim().toUpperCase();
  const duplicate = findWaybillRow(sheet, waybill);
  if (duplicate) {
    return { duplicate: true, row: duplicate };
  }

  sheet.appendRow([
    payload.scannedAt ? new Date(payload.scannedAt) : new Date(),
    payload.employeeName || "Unknown",
    waybill,
    payload.courier || "",
    payload.scannedAt || "",
    payload.source || "",
    String(payload.duplicate).toLowerCase() === "true" ? "local-duplicate" : "new",
  ]);

  return { duplicate: false };
}

function ensureHeaderRow(sheet) {
  if (sheet.getLastRow() > 0) {
    return;
  }

  sheet.appendRow([
    "Saved At",
    "Employee Name",
    "Waybill",
    "Courier",
    "Scanned At",
    "Source",
    "Status",
  ]);
}

function findWaybillRow(sheet, waybill) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return null;
  }

  const values = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
  for (let index = 0; index < values.length; index += 1) {
    if (String(values[index][0]).trim().toUpperCase() === waybill) {
      return index + 2;
    }
  }

  return null;
}

function jsonResponse(payload, statusCode) {
  const output = ContentService.createTextOutput(JSON.stringify(payload));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

function responseFor(callback, payload) {
  if (callback) {
    const output = ContentService.createTextOutput(`${callback}(${JSON.stringify(payload)});`);
    output.setMimeType(ContentService.MimeType.JAVASCRIPT);
    return output;
  }

  return jsonResponse(payload);
}
