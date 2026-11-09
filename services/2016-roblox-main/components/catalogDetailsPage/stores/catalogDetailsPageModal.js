import { useState } from "react";
import { createContainer } from "unstated-next";
import { purchaseItem } from "../../../services/economy";
import PurchaseError from "../purchaseError";

const getPurchaseErrorMessage = error => {
  const data = error && error.response ? error.response.data : null;
  if (typeof data === "string" && data.trim()) return data.trim().slice(0, 500);
  if (data && Array.isArray(data.errors) && data.errors.length) {
    const first = data.errors[0];
    if (first && (first.message || first.title || first.code)) {
      return String(first.message || first.title || first.code).slice(0, 500);
    }
  }
  if (data && (data.message || data.title || data.error)) {
    return String(data.message || data.title || data.error).slice(0, 500);
  }
  return error && error.message ? String(error.message).slice(0, 500) : "The purchase could not be completed.";
};

const CatalogDetailsPageModal = createContainer(() => {
  const [purchaseState, setPurchaseState] = useState("PURCHASE");
  const [isPurchasePromptOpen, setIsPurchasePromptOpen] = useState(false);
  const [purchaseDetails, setPurchaseDetails] = useState(null);
  const [currency, setCurrency] = useState(null);
  const [purchaseErrorMessage, setPurchaseErrorMessage] = useState("");
  const [isPurchasing, setIsPurchasing] = useState(false);

  return {
    isPurchasePromptOpen,
    purchaseDetails,
    purchaseState,
    setPurchaseState,
    currency,
    setCurrency,
    purchaseErrorMessage,

    openPurchaseModal: (details, currentBalanceRobux, currentBalanceTix, currency) => {
      if (isPurchasing) return;
      setIsPurchasePromptOpen(true);
      setPurchaseDetails(details);
      setCurrency(currency);
      setPurchaseErrorMessage("");

      const newBalance = currency === 1
        ? currentBalanceRobux - details.price
        : currentBalanceTix - details.priceTickets;
      setPurchaseState(newBalance < 0 ? "INSUFFICIENT_FUNDS" : "PURCHASE");
    },

    closePurchaseModal: () => {
      if (isPurchasing) return;
      setIsPurchasePromptOpen(false);
    },

    purchaseItem: async () => {
      setIsPurchasing(true);
      setPurchaseErrorMessage("");
      try {
        const result = await purchaseItem({
          assetId: purchaseDetails.assetId,
          productId: purchaseDetails.productId,
          sellerId: purchaseDetails.sellerId,
          userAssetId: purchaseDetails.userAssetId,
          price: currency === 1 ? purchaseDetails.price : purchaseDetails.priceTickets,
          expectedCurrency: currency,
        });

        if (!result || !result.purchased) {
          const reason = result && (result.message || result.reason)
            ? String(result.message || result.reason)
            : "The server did not confirm the purchase.";
          setPurchaseErrorMessage(reason.slice(0, 500));
          const failure = new PurchaseError("PURCHASE_ERROR", reason);
          if (result && result.reason === "InsufficientFunds") {
            failure.state = "INSUFFICIENT_FUNDS";
          }
          throw failure;
        }
        return result;
      } catch (error) {
        const message = getPurchaseErrorMessage(error);
        setPurchaseErrorMessage(message);
        if (error instanceof PurchaseError) throw error;

        const failure = new PurchaseError(
          /insufficient funds|not enough (robux|tickets)/i.test(message)
            ? "INSUFFICIENT_FUNDS"
            : "PURCHASE_ERROR",
          message
        );
        throw failure;
      } finally {
        setIsPurchasing(false);
      }
    },
  };
});

export default CatalogDetailsPageModal;
