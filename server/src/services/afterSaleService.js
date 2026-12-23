// Phase 4 — Serializers for returns, delivery disputes and reviews.

import { canContestReturn, canPerformReturnAction } from '../utils/returnRules.js';

export function formatReturn(ret) {
  if (!ret) return null;
  return {
    id: ret.id,
    orderId: ret.orderId,
    status: ret.status,
    reason: ret.reason || null,
    photoUrl: ret.photoUrl || null,
    requestedAt: ret.requestedAt || ret.createdAt || null,
    sentBackAt: ret.sentBackAt || null,
    receivedAt: ret.receivedAt || null,
    refundDueAt: ret.refundDueAt || null,
    refundedAt: ret.refundedAt || null,
    isContested: !!ret.isContested,
    contestReason: ret.contestReason || null,
    contestedAt: ret.contestedAt || null,
    contestResolvedAt: ret.contestResolvedAt || null,
    contestDecision: ret.contestDecision || null,
    contestNote: ret.contestNote || null,
    createdAt: ret.createdAt,
    updatedAt: ret.updatedAt,
    capabilities: {
      canSendBack: canPerformReturnAction({
        actorRole: 'BUYER',
        action: 'sendBack',
        fromStatus: ret.status,
        isContested: ret.isContested,
      }).ok,
      canCancel: canPerformReturnAction({
        actorRole: 'BUYER',
        action: 'cancel',
        fromStatus: ret.status,
        isContested: ret.isContested,
      }).ok,
      canReceive: canPerformReturnAction({
        actorRole: 'SELLER',
        action: 'receive',
        fromStatus: ret.status,
        isContested: ret.isContested,
      }).ok,
      canRefund: canPerformReturnAction({
        actorRole: 'SELLER',
        action: 'refund',
        fromStatus: ret.status,
        isContested: ret.isContested,
      }).ok,
      canContest: canContestReturn(ret),
      canResolveContest: !!ret.isContested,
    },
  };
}

export function formatDispute(dispute) {
  if (!dispute) return null;
  return {
    id: dispute.id,
    orderId: dispute.orderId,
    reason: dispute.reason,
    photoUrl: dispute.photoUrl || null,
    status: dispute.status,
    createdAt: dispute.createdAt,
    resolvedAt: dispute.resolvedAt || null,
    decisionNote: dispute.decisionNote || null,
    updatedAt: dispute.updatedAt,
  };
}

export function formatReview(review) {
  if (!review) return null;
  return {
    id: review.id,
    orderId: review.orderId,
    orderItemId: review.orderItemId,
    productId: review.productId,
    rating: review.rating,
    comment: review.comment || null,
    isVerifiedBuyer: !!review.isVerifiedBuyer,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

// Public review payload: never expose the buyer's email or phone.
export function maskBuyerName(fullName) {
  if (!fullName) return 'Acheteur vérifié';
  const parts = String(fullName).trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1).toUpperCase()}.`;
}

export function formatPublicReview(review) {
  return {
    id: review.id,
    rating: review.rating,
    comment: review.comment || null,
    isVerifiedBuyer: !!review.isVerifiedBuyer,
    createdAt: review.createdAt,
    buyerName: maskBuyerName(review.buyer?.fullName),
  };
}
