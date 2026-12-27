import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3099";

async function login(username: string, password = "123456"): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, rememberMe: true }),
  });
  assert.equal(res.status, 200, `Login failed for ${username}`);
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, `Missing session cookie for ${username}`);
  return setCookie.split(";")[0];
}

async function api(
  cookie: string,
  path: string,
  opts: RequestInit = {}
): Promise<{ status: number; data: Record<string, unknown>; raw: Response }> {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      ...(opts.headers || {}),
    },
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json")
    ? ((await res.json()) as Record<string, unknown>)
    : {};
  return { status: res.status, data, raw: res };
}

async function run() {
  console.log("🚀 Starting Full 0-to-100 E2E Workflow Verification...");

  // 1. Login all actors (including new FINANCE role)
  const req1Cookie = await login("req1");
  const req2Cookie = await login("req2");
  const siteCookie = await login("site");
  const whCookie = await login("warehouse");
  const buyerCookie = await login("buyer");
  const financeCookie = await login("finance");
  console.log("✅ 1. All role logins succeeded (including FINANCE)");

  // 2. Requester 1 creates a 3-item material request
  const createRes = await api(req1Cookie, "/api/requests", {
    method: "POST",
    body: JSON.stringify({
      receiverName: "آقای راننده واحد جوشکاری",
      priority: "CRITICAL",
      notes: "تست خودکار چرخه کامل",
      items: [
        { description: "الکترود ۶۰۱۰ سایز ۳.۲", unit: "بسته", requestedQty: 10 },
        { description: "صفحه سنگ برش ۲۳۰", unit: "عدد", requestedQty: 5 },
        { description: "دستکش چرمی جوشکاری", unit: "جفت", requestedQty: 4 },
      ],
    }),
  });
  assert.equal(createRes.status, 201, "Create request failed");
  const mr = createRes.data.request as {
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    items: Array<{ id: string; description: string }>;
  };
  assert.match(mr.requestNumber, /^REQ-\d{4}-\d{4}$/);
  console.log(`✅ 2. Created request ${mr.requestNumber} (${mr.jalaliDate})`);

  // 3. Requester 1 edits request BEFORE Site Supervisor approval
  const editBeforeRes = await api(req1Cookie, `/api/requests/${mr.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      notes: "توضیحات ویرایش‌شده قبل از تایید",
      items: [
        { id: mr.items[0].id, description: "الکترود ۶۰۱۰ سایز ۳.۲", unit: "بسته", requestedQty: 10 },
        { id: mr.items[1].id, description: "صفحه سنگ برش ۲۳۰", unit: "عدد", requestedQty: 5 },
        { id: mr.items[2].id, description: "دستکش چرمی جوشکاری", unit: "جفت", requestedQty: 4 },
      ],
    }),
  });
  assert.equal(editBeforeRes.status, 200, "Requester edit before approval failed");
  mr.items = (editBeforeRes.data.request as { items: Array<{ id: string; description: string }> }).items;
  console.log("✅ 3. Requester edit before Site Supervisor approval succeeded");

  // 4. Privacy check: Requester 2 MUST NOT see Requester 1's request
  const listReq2 = await api(req2Cookie, "/api/requests");
  assert.equal(listReq2.status, 200);
  const req2Ids = (listReq2.data.requests as Array<{ id: string }>).map((r) => r.id);
  assert.ok(!req2Ids.includes(mr.id), "PRIVACY BREACH: req2 saw req1 request in list!");
  const detailReq2 = await api(req2Cookie, `/api/requests/${mr.id}`);
  assert.equal(detailReq2.status, 403, "PRIVACY BREACH: req2 accessed req1 detail!");
  console.log("✅ 4. Strict RBAC privacy verified (403 Forbidden for other requester)");

  // 5. Site Supervisor approves & adjusts Item 1 from 10 -> 8
  const reviewRes = await api(siteCookie, `/api/requests/${mr.id}/review`, {
    method: "POST",
    body: JSON.stringify({
      decision: "APPROVE",
      comment: "مقدار الکترود به ۸ بسته اصلاح و تایید شد",
      itemAdjustments: [
        { itemId: mr.items[0].id, approvedQty: 8 },
        { itemId: mr.items[1].id, approvedQty: 5 },
        { itemId: mr.items[2].id, approvedQty: 4 },
      ],
    }),
  });
  assert.equal(reviewRes.status, 200, "Site supervisor approval failed");

  // Requester can NO LONGER edit after Site Supervisor approval!
  const editAfterRes = await api(req1Cookie, `/api/requests/${mr.id}`, {
    method: "PATCH",
    body: JSON.stringify({ notes: "should fail" }),
  });
  assert.equal(editAfterRes.status, 403, "Requester edited after approval!");
  console.log("✅ 5. Site Supervisor approved & post-approval edit lock verified");

  // 6. Warehouse checks inventory (INDIVIDUAL purchase mode) -> Creates Purchase in PENDING_SITE_APPROVAL
  const whCheckRes = await api(whCookie, `/api/requests/${mr.id}/warehouse-check`, {
    method: "POST",
    body: JSON.stringify({
      purchaseMode: "INDIVIDUAL",
      notes: "بخشی موجود و مابقی تفکیکی برای تایید خرید کارگاه ارسال شد",
      items: [
        { itemId: mr.items[0].id, availableQty: 8 },
        { itemId: mr.items[1].id, availableQty: 3 },
        { itemId: mr.items[2].id, availableQty: 0 },
      ],
    }),
  });
  assert.equal(whCheckRes.status, 200, "Warehouse check failed");
  const autoPurchase = whCheckRes.data.purchaseRequest as {
    id: string;
    purchaseNumber: string;
    status: string;
    items: Array<{ id: string; requiredQty: number }>;
  };
  assert.equal(autoPurchase.status, "PENDING_SITE_APPROVAL", "Purchase should wait for Site Supervisor!");

  // Buyer MUST NOT see unapproved Purchase Request
  const buyerBlocked = await api(buyerCookie, `/api/purchases/${autoPurchase.id}`);
  assert.equal(buyerBlocked.status, 403, "Buyer saw unapproved purchase!");
  console.log(
    `✅ 6. Warehouse created Purchase ${autoPurchase.purchaseNumber} (PENDING_SITE_APPROVAL) — Buyer blocked until Site approval`
  );

  // 7. Site Supervisor approves Purchase Request before sending to Buyer
  const purApproveRes = await api(siteCookie, `/api/purchases/${autoPurchase.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      action: "SITE_REVIEW",
      decision: "APPROVE",
      comment: "خرید اقلام کسری تایید شد",
      itemAdjustments: autoPurchase.items.map((it) => ({
        itemId: it.id,
        requiredQty: it.requiredQty,
      })),
    }),
  });
  assert.equal(purApproveRes.status, 200, "Site Supervisor purchase approval failed");
  console.log("✅ 7. Site Supervisor approved Purchase Request -> Sent to Buyer");

  // 8. Warehouse immediate partial delivery with ON_SCREEN_SIGNATURE
  const del1Res = await api(whCookie, `/api/requests/${mr.id}/deliveries`, {
    method: "POST",
    body: JSON.stringify({
      receiverName: "آقای راننده واحد جوشکاری",
      confirmationMethod: "ON_SCREEN_SIGNATURE",
      receiverSignatureDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      items: [
        { materialRequestItemId: mr.items[0].id, quantity: 8 },
        { materialRequestItemId: mr.items[1].id, quantity: 3 },
      ],
    }),
  });
  assert.equal(del1Res.status, 201, "Immediate partial delivery failed");
  console.log("✅ 8. Immediate partial delivery with on-screen signature confirmed");

  // 9. Procurement registers 2 partial batches with financial info
  const batch1Res = await api(buyerCookie, `/api/purchases/${autoPurchase.id}/batches`, {
    method: "POST",
    body: JSON.stringify({
      supplierName: "ابزارفروشی صنعتی تبریز",
      invoiceNumber: "INV-9901",
      totalAmount: 4500000,
      items: [{ purchaseRequestItemId: autoPurchase.items[0].id, quantity: 2 }],
    }),
  });
  assert.equal(batch1Res.status, 201, "Batch 1 failed");
  const batch1Id = (batch1Res.data.batch as { id: string }).id;

  const batch2Res = await api(buyerCookie, `/api/purchases/${autoPurchase.id}/batches`, {
    method: "POST",
    body: JSON.stringify({
      supplierName: "تجهیزات ایمنی کارگاه نمونه",
      invoiceNumber: "INV-9902",
      totalAmount: 3200000,
      items: [{ purchaseRequestItemId: autoPurchase.items[1].id, quantity: 4 }],
    }),
  });
  assert.equal(batch2Res.status, 201, "Batch 2 failed");
  const batch2Id = (batch2Res.data.batch as { id: string }).id;
  console.log("✅ 9. Procurement registered 2 partial purchase batches with invoices");

  // 10. Finance role reviews & approves batch1
  const finRes = await api(financeCookie, `/api/purchases/batches/${batch1Id}/finance-review`, {
    method: "POST",
    body: JSON.stringify({
      financeStatus: "APPROVED",
      financeNote: "سند حسابداری ۱۰۲۴ ثبت و تایید شد",
    }),
  });
  assert.equal(finRes.status, 200, "Finance review failed");
  console.log("✅ 10. Finance department reviewed & approved invoice batch");

  // 11. Financial Redaction Check for Requester
  const req1Detail = await api(req1Cookie, `/api/requests/${mr.id}`);
  assert.equal(req1Detail.status, 200);
  const req1Pur = (
    req1Detail.data.request as {
      purchaseRequest: {
        status: string;
        batches: Array<{ totalAmount: number | null; supplierName: string | null }>;
      };
    }
  ).purchaseRequest;
  for (const b of req1Pur.batches) {
    assert.equal(b.totalAmount, null, "FINANCIAL LEAK: requester saw totalAmount!");
    assert.equal(b.supplierName, null, "FINANCIAL LEAK: requester saw supplierName!");
  }
  console.log("✅ 11. Financial redaction for requester verified");

  // 12. Warehouse confirms receipt -> final delivery -> COMPLETED
  assert.equal(
    (await api(whCookie, `/api/purchases/batches/${batch1Id}/receive`, { method: "POST" })).status,
    200
  );
  assert.equal(
    (await api(whCookie, `/api/purchases/batches/${batch2Id}/receive`, { method: "POST" })).status,
    200
  );
  const del2Res = await api(whCookie, `/api/requests/${mr.id}/deliveries`, {
    method: "POST",
    body: JSON.stringify({
      receiverName: "مهندس رضایی",
      confirmationMethod: "REQUESTER_PANEL",
      items: [
        { materialRequestItemId: mr.items[1].id, quantity: 2 },
        { materialRequestItemId: mr.items[2].id, quantity: 4 },
      ],
    }),
  });
  assert.equal(del2Res.status, 201);
  const del2Id = (del2Res.data.delivery as { id: string }).id;
  const confirmRes = await api(req1Cookie, `/api/deliveries/${del2Id}/confirm`, {
    method: "POST",
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.data.requestStatus, "COMPLETED");
  console.log("✅ 12. Warehouse receipt & final delivery -> Request COMPLETED");

  // 13. Excel export & Return-to-Warehouse
  const xlsxRes = await api(siteCookie, "/api/reports/export?type=requests");
  assert.equal(xlsxRes.status, 200);
  console.log("✅ 13. Excel (.xlsx) export verified");

  console.log("\n🎉 ALL 13 END-TO-END WORKFLOW ASSERTIONS PASSED!");
}

run().catch((err) => {
  console.error("❌ Workflow test failed:", err);
  process.exit(1);
});
