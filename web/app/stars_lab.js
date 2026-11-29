/* Built-in, isolated Stars payment SECURITY LAB. No TDLib, bot API, fetch,
 * network, credential, purchase, or extension execution capabilities.
 * Every event here is synthetic; no claim of a real Telegram transaction.
 */
(function (root) {
  "use strict";
  const ORDER = Object.freeze({
    order_id: "lab-order-001",
    invoice_payload: "lab-fixture-order-001",
    currency: "XTR",
    total_amount: 30,
  });
  const SCENARIOS = Object.freeze({
    checkout: "pre_checkout_query",
    client_result: "local_client_payment_result",
    cancelled: "cancelled_payment",
    wrong_amount: "invalid_amount_receipt",
    wrong_payload: "invalid_payload_receipt",
    receipt: "synthetic_successful_payment",
    duplicate: "repeated_successful_payment",
  });

  function createLab() {
    let stage = "created";
    let syntheticReceipt = null;
    let syntheticDeliveries = 0;
    const log = [];
    const append = (event, accepted, detail) => {
      const record = { event, accepted, detail, offline_only: true };
      log.push(record);
      return record;
    };
    const snapshot = () => ({
      stage, simulated_content_unlocked: syntheticReceipt !== null,
      simulated_deliveries: syntheticDeliveries,
      synthetic_charge_id: syntheticReceipt,
      log: log.map((item) => ({ ...item })),
      offline_only: true,
    });
    function dispatch(event) {
      if (!Object.values(SCENARIOS).includes(event)) {
        throw new TypeError("Unknown offline lab scenario");
      }
      if (event === SCENARIOS.checkout) {
        if (stage === "created") {
          stage = "awaiting_payment";
          append(event, true, "Pre-checkout accepted; content remains locked.");
        } else {
          append(event, false, "Checkout already started or closed.");
        }
      } else if (event === SCENARIOS.client_result) {
        append(event, false, "Local client result is not an authenticated bot payment.");
      } else if (event === SCENARIOS.cancelled) {
        if (stage === "awaiting_payment") stage = "cancelled";
        append(event, false, "Payment cancelled; no content released.");
      } else if (event === SCENARIOS.wrong_amount || event === SCENARIOS.wrong_payload) {
        append(event, false, "Invoice amount/payload mismatch; no content released.");
      } else if (event === SCENARIOS.receipt) {
        if (stage !== "awaiting_payment" || syntheticReceipt !== null) {
          append(event, false, "Receipt is stale, duplicated or out of order.");
        } else {
          // Entirely synthetic fixture. A real merchant must receive and validate
          // successful_payment on ITS OWN bot backend; this is not an adapter for it.
          const receipt = {
            telegram_payment_charge_id: "offline-example-charge-001",
            invoice_payload: ORDER.invoice_payload,
            currency: ORDER.currency,
            total_amount: ORDER.total_amount,
          };
          if (receipt.invoice_payload !== ORDER.invoice_payload ||
              receipt.currency !== "XTR" ||
              receipt.total_amount !== ORDER.total_amount) {
            append(event, false, "Invalid synthetic receipt.");
          } else {
            syntheticReceipt = receipt.telegram_payment_charge_id;
            syntheticDeliveries++;
            stage = "fulfilled_in_simulation";
            append(event, true, "Local test delivered ONCE; no real payment made.");
          }
        }
      } else if (event === SCENARIOS.duplicate) {
        append(event, false, "Repeated charge ignored; never deliver twice.");
      }
      return snapshot();
    }
    return { dispatch, snapshot, reset: () => createLab() };
  }

  root.DyrakStarsLab = Object.freeze({
    id: "stars-payment-security-lab",
    displayName: "Stars Payment Security Lab",
    order: ORDER,
    scenarios: SCENARIOS,
    createLab,
  });
})(typeof window !== "undefined" ? window : globalThis);
