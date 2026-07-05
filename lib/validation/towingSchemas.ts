import { z } from "zod";
import { DESTINATION_TYPES, REQUEST_STATUSES, VEHICLE_TYPES } from "@/lib/domain/towing";

const PartnerMechanicIdSchema = z
  .union([
    z.number().int().positive(),
    z.string().uuid(),
    z.string().regex(/^\d+$/).transform((value) => Number(value)),
  ])
  .optional()
  .nullable();

export const CoordinatesSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  address: z.string().trim().min(3),
});

export const CreateTowRequestSchema = z.object({
  customer_name: z.string().trim().min(2).max(120).optional(),
  customer_phone: z.string().trim().min(6).max(30).optional(),
  pickup: CoordinatesSchema,
  dropoff: CoordinatesSchema,
  car_type: z.enum(VEHICLE_TYPES),
  fault_type_id: z.number().int().positive(),
  notes: z.string().trim().max(500).optional(),
  destination_type: z.enum(DESTINATION_TYPES).default("custom"),
  destination_place_name: z.string().trim().max(160).optional(),
  destination_notes: z.string().trim().max(300).optional(),
  partner_mechanic_id: PartnerMechanicIdSchema,
});

export const CancelTowRequestSchema = z.object({ reason: z.string().trim().max(300).optional() }).optional();

export const DriverApplicationSchema = z.object({
  full_name: z.string().min(2, "Driver full name is required.").transform((v) => v.trim()),
  phone: z.string().min(6, "Driver phone number is required.").transform((v) => v.trim()),
  date_of_birth: z.string().min(4),
  ghana_card_number: z.string().min(6).transform((v) => v.trim()),
  ghana_card_photo_path: z.string().min(1),
  residential_address: z.string().min(5).transform((v) => v.trim()),
  emergency_contact_name: z.string().min(2).transform((v) => v.trim()),
  emergency_contact_phone: z.string().min(6).transform((v) => v.trim()),
  license_number: z.string().min(4).transform((v) => v.trim()),
  license_photo_url: z.string().min(1).optional(),
  truck_plate_number: z.string().min(3).transform((v) => v.trim().toUpperCase()),
  truck_type: z.enum(["pickup", "heavy_truck", "other"]).default("heavy_truck"),
  truck_capacity_tons: z.number().positive().optional(),
});

export const DriverProfileUpdateSchema = z.object({
  full_name: z.string().min(2).max(120).transform((v) => v.trim()).optional(),
  phone: z.string().min(6).max(30).transform((v) => v.trim()).optional(),
  residential_address: z.string().min(5).max(240).transform((v) => v.trim()).optional(),
  emergency_contact_name: z.string().min(2).max(120).transform((v) => v.trim()).optional(),
  emergency_contact_phone: z.string().min(6).max(30).transform((v) => v.trim()).optional(),
  truck_plate_number: z.string().min(3).max(40).transform((v) => v.trim().toUpperCase()).optional(),
  truck_type: z.enum(["pickup", "heavy_truck", "other"]).optional(),
  truck_capacity_tons: z.number().positive().optional().nullable(),
});

export const DriverAvailabilitySchema = z.object({
  is_online: z.boolean(),
  location: z
    .object({
      lat: z.number().finite().min(-90).max(90),
      lng: z.number().finite().min(-180).max(180),
    })
    .optional(),
});

export const AssignDriverSchema = z.object({ driver_id: z.string().uuid() });

export const AdminRequestStatusSchema = z.object({
  status: z.enum(REQUEST_STATUSES),
  cancel_reason: z.string().trim().max(300).optional(),
  clear_driver: z.boolean().optional(),
});

export const DriverJobStatusSchema = z.object({
  status: z.enum(["arrived", "towing", "completed", "cancelled"]),
});

export const DriverApprovalSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(300).optional(),
    rejection_reason: z.string().trim().max(300).optional(),
  })
  .transform((value) => ({
    decision: value.decision,
    reason: value.reason ?? value.rejection_reason,
  }));

export const PartnerMechanicSchema = z.object({
  name: z.string().min(2).max(140).transform((v) => v.trim()),
  phone: z.string().max(30).optional().nullable(),
  address: z.string().min(3).max(240).transform((v) => v.trim()),
  area: z.string().max(120).optional().nullable(),
  latitude: z.number().finite().min(-90).max(90).optional().nullable(),
  longitude: z.number().finite().min(-180).max(180).optional().nullable(),
  services: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  is_active: z.boolean().optional().default(true),
  is_featured: z.boolean().optional().default(false),
});

export function zodMessage(error: z.ZodError) {
  const firstIssue = error.issues[0];
  return firstIssue ? `${firstIssue.path.join(".")}: ${firstIssue.message}` : "Invalid request.";
}


export const TrackLookupSchema = z.object({
  phone: z.string().trim().min(6).max(30),
  tracking_code: z.string().trim().min(5).max(30).transform((value) => value.toUpperCase()),
});
