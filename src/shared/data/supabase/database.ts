export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      app_compatibility: {
        Row: { singleton: boolean; minimum_version: string; updated_at: string }
        Insert: { singleton?: boolean; minimum_version: string; updated_at?: string }
        Update: { singleton?: boolean; minimum_version?: string; updated_at?: string }
        Relationships: []
      }
      membership_history: {
        Row: {
          revoked_at: string | null
          tenant_id: string
          user_id: string
        }
        Insert: {
          revoked_at?: string | null
          tenant_id: string
          user_id: string
        }
        Update: {
          revoked_at?: string | null
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          role: Database["public"]["Enums"]["member_role"]
          tenant_id: string
          user_id: string
        }
        Insert: {
          role: Database["public"]["Enums"]["member_role"]
          tenant_id: string
          user_id: string
        }
        Update: {
          role?: Database["public"]["Enums"]["member_role"]
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_changes: {
        Row: {
          change: Json
          received_at: string
          sequence: number
          tenant_id: string
        }
        Insert: {
          change: Json
          received_at?: string
          sequence: number
          tenant_id: string
        }
        Update: {
          change?: Json
          received_at?: string
          sequence?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_changes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_counters: {
        Row: {
          sequence: number
          tenant_id: string
        }
        Insert: {
          sequence?: number
          tenant_id: string
        }
        Update: {
          sequence?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_counters_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_evidence_decisions: {
        Row: {
          change_sequence: number
          decided_at: string
          decision_id: number
          evidence_id: string
          outcome: Database["public"]["Enums"]["stock_evidence_outcome"]
          reviewer_id: string
          tenant_id: string
        }
        Insert: {
          change_sequence?: number
          decided_at?: string
          decision_id?: never
          evidence_id: string
          outcome: Database["public"]["Enums"]["stock_evidence_outcome"]
          reviewer_id: string
          tenant_id: string
        }
        Update: {
          change_sequence?: number
          decided_at?: string
          decision_id?: never
          evidence_id?: string
          outcome?: Database["public"]["Enums"]["stock_evidence_outcome"]
          reviewer_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_evidence_decisions_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: true
            referencedRelation: "stock_rejected_evidence"
            referencedColumns: ["evidence_id"]
          },
          {
            foreignKeyName: "stock_evidence_decisions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_items: {
        Row: {
          active: boolean
          item_id: string
          name: string
          tenant_id: string
        }
        Insert: {
          active?: boolean
          item_id: string
          name: string
          tenant_id: string
        }
        Update: {
          active?: boolean
          item_id?: string
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_operations: {
        Row: {
          movement: Json
          operation_id: string
          payload_hash: string
          received_at: string
          reviewed_by: string | null
          tenant_id: string
        }
        Insert: {
          movement: Json
          operation_id: string
          payload_hash: string
          received_at?: string
          reviewed_by?: string | null
          tenant_id: string
        }
        Update: {
          movement?: Json
          operation_id?: string
          payload_hash?: string
          received_at?: string
          reviewed_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_operations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_rejected_evidence: {
        Row: {
          actor_id: string
          delta: number
          evidence_id: string
          item_id: string
          operation_id: string
          payload_hash: string
          reason: Database["public"]["Enums"]["stock_evidence_reason"]
          recorded_at: number
          submitted_at: string
          tenant_id: string
        }
        Insert: {
          actor_id: string
          delta: number
          evidence_id?: string
          item_id: string
          operation_id: string
          payload_hash: string
          reason: Database["public"]["Enums"]["stock_evidence_reason"]
          recorded_at: number
          submitted_at?: string
          tenant_id: string
        }
        Update: {
          actor_id?: string
          delta?: number
          evidence_id?: string
          item_id?: string
          operation_id?: string
          payload_hash?: string
          reason?: Database["public"]["Enums"]["stock_evidence_reason"]
          recorded_at?: number
          submitted_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_rejected_evidence_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_retention: {
        Row: { min_cursor: number; tenant_id: string; updated_at: string }
        Insert: { min_cursor?: number; tenant_id: string; updated_at?: string }
        Update: { min_cursor?: number; tenant_id?: string; updated_at?: string }
        Relationships: [
          {
            foreignKeyName: "stock_retention_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_totals: {
        Row: {
          discrepancy: boolean | null
          item_id: string
          quantity: number
          tenant_id: string
        }
        Insert: {
          discrepancy?: boolean | null
          item_id: string
          quantity?: number
          tenant_id: string
        }
        Update: {
          discrepancy?: boolean | null
          item_id?: string
          quantity?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_totals_tenant_id_item_id_fkey"
            columns: ["tenant_id", "item_id"]
            isOneToOne: true
            referencedRelation: "stock_items"
            referencedColumns: ["tenant_id", "item_id"]
          },
        ]
      }
      tenants: {
        Row: {
          id: string
          name: string
        }
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_minimum_app_version: { Args: Record<PropertyKey, never>; Returns: string }
      decide_stock_evidence: {
        Args: {
          p_evidence: string
          p_outcome: Database["public"]["Enums"]["stock_evidence_outcome"]
        }
        Returns: Json
      }
      get_stock_evidence: { Args: { p_evidence: string }; Returns: Json }
      list_stock_evidence: {
        Args: { p_after?: string; p_tenant: string }
        Returns: Json
      }
      pull_stock: { Args: { p_after: number; p_tenant: string }; Returns: Json }
      record_stock_movement: {
        Args: {
          p_delta: number
          p_item: string
          p_operation: string
          p_recorded_at: number
          p_tenant: string
        }
        Returns: Json
      }
      stock_operation_states: {
        Args: { p_cursor: number; p_operations: string[]; p_tenant: string }
        Returns: Json
      }
      stock_snapshot_page: {
        Args: { p_after?: string; p_cursor?: number; p_tenant: string }
        Returns: Json
      }
      submit_rejected_evidence: {
        Args: {
          p_delta: number
          p_item: string
          p_operation: string
          p_reason: Database["public"]["Enums"]["stock_evidence_reason"]
          p_recorded_at: number
          p_tenant: string
        }
        Returns: Json
      }
    }
    Enums: {
      member_role: "owner" | "pharmacist" | "staff"
      stock_evidence_outcome: "approved" | "rejected"
      stock_evidence_reason: "revoked" | "id-reused" | "invalid-operation"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      member_role: ["owner", "pharmacist", "staff"],
      stock_evidence_outcome: ["approved", "rejected"],
      stock_evidence_reason: ["revoked", "id-reused", "invalid-operation"],
    },
  },
} as const
