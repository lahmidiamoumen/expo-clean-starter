export interface StockAdjustment {
  readonly tenantId: string;
  readonly operationId: string;
  readonly actorId: string;
  readonly itemId: string;
  readonly delta: number;
  readonly recordedAt: number;
}
