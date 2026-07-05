export const REQUEST_STATUSES = ["pending", "accepted", "arrived", "towing", "completed", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const DRIVER_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

export const USER_ROLES = ["customer", "driver", "admin", "super_admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const VEHICLE_TYPES = ["sedan", "suv", "pickup", "minivan", "bus", "motorbike", "heavy_truck", "other"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const DESTINATION_TYPES = ["custom", "nearby_mechanic", "partner_mechanic", "home", "dealership", "workshop"] as const;

// Ghana-focused towing safety guard. This prevents bad manual coordinates
// from creating impossible routes and overflowing database numeric columns.
export const MAX_REASONABLE_TOW_DISTANCE_KM = 1000;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

export const ACTIVE_REQUEST_STATUSES: RequestStatus[] = ["pending", "accepted", "arrived", "towing"];
export const ACTIVE_DRIVER_JOB_STATUSES: RequestStatus[] = ["accepted", "arrived", "towing"];
export const TERMINAL_REQUEST_STATUSES: RequestStatus[] = ["completed", "cancelled"];

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "Searching",
  accepted: "Driver assigned",
  arrived: "Driver arrived",
  towing: "Towing",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const DESTINATION_TYPE_LABEL: Record<DestinationType, string> = {
  custom: "Own destination",
  nearby_mechanic: "Nearby mechanic",
  partner_mechanic: "Partner mechanic",
  home: "Home",
  dealership: "Dealership",
  workshop: "Workshop",
};

export const CUSTOMER_TRACKING_COPY: Record<RequestStatus, string> = {
  pending: "Looking for a nearby driver…",
  accepted: "Driver is on the way to you",
  arrived: "Driver has arrived at your location",
  towing: "Your vehicle is being towed",
  completed: "Job completed",
  cancelled: "Request cancelled",
};

export const DRIVER_STATUS_COPY: Partial<Record<RequestStatus, string>> = {
  accepted: "Go to customer pickup",
  arrived: "Load the vehicle safely",
  towing: "Tow vehicle to destination",
  completed: "Job completed",
  cancelled: "Job cancelled",
};

export const DRIVER_WORKFLOW_STEPS: Array<{ status: RequestStatus; label: string; description: string }> = [
  { status: "accepted", label: "Accepted", description: "Drive to the customer's pickup point." },
  { status: "arrived", label: "Arrived", description: "Confirm the vehicle and prepare loading." },
  { status: "towing", label: "Towing", description: "Vehicle is loaded and moving to destination." },
  { status: "completed", label: "Completed", description: "Vehicle delivered and job closed." },
];

export const DRIVER_ALLOWED_TRANSITIONS: Partial<Record<RequestStatus, RequestStatus[]>> = {
  accepted: ["arrived", "cancelled"],
  arrived: ["towing", "cancelled"],
  towing: ["completed"],
};

export function isRequestStatus(value: string | null): value is RequestStatus {
  return REQUEST_STATUSES.includes(value as RequestStatus);
}

export function isTerminalRequestStatus(status: RequestStatus | string | null | undefined) {
  return TERMINAL_REQUEST_STATUSES.includes(status as RequestStatus);
}

export function isActiveDriverJobStatus(status: RequestStatus | string | null | undefined) {
  return ACTIVE_DRIVER_JOB_STATUSES.includes(status as RequestStatus);
}

export function canDriverTransition(from: string, to: RequestStatus) {
  return Boolean(DRIVER_ALLOWED_TRANSITIONS[from as RequestStatus]?.includes(to));
}

export function timestampUpdateForStatus(status: RequestStatus) {
  const now = new Date().toISOString();
  if (status === "accepted") return { accepted_at: now };
  if (status === "arrived") return { arrived_at: now };
  if (status === "completed") return { completed_at: now };
  if (status === "cancelled") return { cancelled_at: now };
  return {};
}

export function resetAssignmentFields() {
  return {
    driver_id: null,
    accepted_at: null,
    arrived_at: null,
    completed_at: null,
    cancelled_at: null,
    cancel_reason: null,
  };
}

export function roundKm(distanceKm: number) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 0;
  return Math.round(distanceKm * 100) / 100;
}

export function quoteTowPriceGhs(distanceKm: number) {
  // Current business rule kept unchanged: GHS 30 base + GHS 4.5/km.
  // Move this to a configurable pricing table before production payments.
  return Math.round((30 + roundKm(distanceKm) * 4.5) * 100) / 100;
}

export function estimatePlatformCommissionGhs(amount: unknown, commissionRate = 0.2) {
  const fare = typeof amount === "number" ? amount : typeof amount === "string" ? Number(amount) : 0;
  if (!Number.isFinite(fare) || fare <= 0) return 0;
  return Math.round(fare * commissionRate * 100) / 100;
}
