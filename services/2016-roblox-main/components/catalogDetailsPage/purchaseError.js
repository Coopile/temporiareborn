export default class PurchaseError extends Error {
  constructor(errorState, message = null) {
    super(message || "Purchase failed with state " + errorState);
    this.name = "PurchaseError";
    this.state = errorState;
  }
}
