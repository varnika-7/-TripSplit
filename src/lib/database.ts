import type { CurrencyCode, ExpenseCategory, MemberRole, MemberStatus, SplitType, TravelMode, TripStatus } from '../types/trip';

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type ForeignKey<Name extends string, Column extends string, Table extends string> = {
  foreignKeyName: Name;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Table;
  referencedColumns: ['id'];
};

type ReadTable<Row, Relationships extends object[] = []> = {
  Row: Row;
  Insert: never;
  Update: never;
  Relationships: Relationships;
};

type Rpc<Args, Returns = undefined> = { Args: Args; Returns: Returns };
type TripId = { p_trip_id: string };
type TripVersion = TripId & { p_version: number };
type MemberId = TripId & { p_member_id: string };
type TripLink<Name extends string> = ForeignKey<`${Name}_trip_id_fkey`, 'trip_id', 'trips'>;

// Browser-facing columns and RPC signatures from the migrations. All writes go
// through RPCs. Supabase derives nested query types from the foreign keys here.
export interface Database {
  public: {
    Tables: {
      profiles: ReadTable<{ id: string; full_name: string; email: string; avatar_initials: string; accent_color: string }>;
      trips: ReadTable<{
        id: string; owner_id: string; description: string; archived_at: string | null; ledger_revision: number;
        version: number; route_version: number; name: string; origin: string; destination: string;
        start_date: string; end_date: string; base_currency: CurrencyCode; status: TripStatus; created_at: string;
      }>;
      trip_members: ReadTable<{
        id: string; trip_id: string; user_id: string; role: MemberRole; status: MemberStatus;
        joined_at: string; left_at: string | null; inactive_windows: Json;
      }, [TripLink<'trip_members'>, ForeignKey<'trip_members_user_id_fkey', 'user_id', 'profiles'>]>;
      trip_invitations: ReadTable<{ trip_id: string; code: string; is_active: boolean; expires_at: string | null },
        [TripLink<'trip_invitations'>]>;
      trip_stops: ReadTable<{
        id: string; trip_id: string; order_index: number; name: string; region: string;
        arrival_at: string | null; departure_at: string | null; duration_label: string;
        notes: string; lat: number; lng: number; is_origin: boolean; is_destination: boolean;
      }, [TripLink<'trip_stops'>]>;
      transport_segments: ReadTable<{
        id: string; trip_id: string; from_stop_id: string; to_stop_id: string; mode: TravelMode;
        estimated_duration: string; distance_label: string; notes: string;
      }, [TripLink<'transport_segments'>]>;
      expenses: ReadTable<{
        id: string; version: number; trip_id: string; title: string; amount_minor: number | string;
        category: ExpenseCategory; occurred_at: string; occurred_on: string; day_number: number;
        paid_by_member_id: string; split_type: SplitType; is_fixed_cost: boolean; notes: string;
      }, [TripLink<'expenses'>]>;
      expense_participants: ReadTable<{
        expense_id: string; member_id: string; share_minor: number | string;
        percentage_basis_points: number | null; is_admin_override: boolean;
      }, [ForeignKey<'expense_participants_expense_id_fkey', 'expense_id', 'expenses'>]>;
      settlement_payments: ReadTable<{
        id: string; trip_id: string; from_member_id: string; to_member_id: string;
        amount_minor: number | string; paid_at: string; recorded_by: string;
      }, [TripLink<'settlement_payments'>]>;
    };
    Views: Record<never, never>;
    Functions: {
      create_trip_with_setup: Rpc<{
        p_name: string; p_origin: string; p_destination: string; p_start_date: string; p_end_date: string; p_base_currency: CurrencyCode;
      }, Json>;
      join_trip_by_code: Rpc<{ p_code: string }, Json>;
      admin_update_member_role: Rpc<MemberId & { p_role: MemberRole }>;
      admin_set_member_status: Rpc<MemberId & { p_status: MemberStatus }>;
      admin_set_trip_status: Rpc<TripId & { p_status: TripStatus }>;
      save_trip_route: Rpc<TripVersion & { p_stops: Json; p_legs: Json }>;
      save_trip_expense: Rpc<TripId & { p_expense_id: string; p_version: number | null; p_expense: Json; p_participants: Json }>;
      delete_trip_expense: Rpc<TripVersion & { p_expense_id: string }>;
      owner_edit_trip: Rpc<TripVersion & { p_route_version: number; p_details: Json }>;
      owner_set_trip_archived: Rpc<TripVersion & { p_archived: boolean }>;
      owner_transfer_trip: Rpc<TripVersion & { p_member_id: string }>;
      member_leave_trip: Rpc<TripId>;
      owner_delete_trip: Rpc<TripVersion & { p_ledger_revision: number }>;
      record_trip_payment: Rpc<TripId & { p_id: string; p_revision: number; p_from: string; p_to: string; p_amount: number }>;
      update_my_trip_profile: Rpc<{ p_name: string }>;
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
}
