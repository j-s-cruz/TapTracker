export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      access_keys: {
        Row: {
          created_at: string;
          household_id: string;
          id: string;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          name: string;
          revoked_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_id: string;
          id?: string;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          name: string;
          revoked_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          id?: string;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          name?: string;
          revoked_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "access_keys_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      added_notifications: {
        Row: {
          claimed_at: string | null;
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          list_entry_id: string;
        };
        ComputedFields: never;
        Insert: {
          claimed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          list_entry_id: string;
        };
        Update: {
          claimed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          list_entry_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "added_notifications_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "added_notifications_list_entry_id_fkey";
            columns: ["list_entry_id"];
            isOneToOne: false;
            referencedRelation: "list_entries";
            referencedColumns: ["id"];
          },
        ];
      };
      household_invites: {
        Row: {
          code_hash: string;
          created_at: string;
          created_by: string | null;
          expires_at: string;
          household_id: string;
          id: string;
          revoked_at: string | null;
          used_at: string | null;
          used_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          household_id: string;
          id?: string;
          revoked_at?: string | null;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          household_id?: string;
          id?: string;
          revoked_at?: string | null;
          used_at?: string | null;
          used_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "household_invites_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      household_members: {
        Row: {
          created_at: string;
          household_id: string;
          role: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_id: string;
          role: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      households: {
        Row: {
          created_at: string;
          household_size: number | null;
          id: string;
          name: string;
          time_zone: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_size?: number | null;
          id?: string;
          name?: string;
          time_zone?: string | null;
        };
        Update: {
          created_at?: string;
          household_size?: number | null;
          id?: string;
          name?: string;
          time_zone?: string | null;
        };
        Relationships: [];
      };
      items: {
        Row: {
          category: string | null;
          created_at: string;
          hidden_at: string | null;
          household_id: string;
          id: string;
          name: string;
          package_size: string | null;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          created_at?: string;
          hidden_at?: string | null;
          household_id: string;
          id?: string;
          name: string;
          package_size?: string | null;
        };
        Update: {
          category?: string | null;
          created_at?: string;
          hidden_at?: string | null;
          household_id?: string;
          id?: string;
          name?: string;
          package_size?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      list_entries: {
        Row: {
          checked_off_at: string | null;
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          item_id: string | null;
          note: string | null;
          quantity: number;
          source: string;
          text: string | null;
        };
        ComputedFields: never;
        Insert: {
          checked_off_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          item_id?: string | null;
          note?: string | null;
          quantity?: number;
          source?: string;
          text?: string | null;
        };
        Update: {
          checked_off_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          item_id?: string | null;
          note?: string | null;
          quantity?: number;
          source?: string;
          text?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "list_entries_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_entries_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "list_entries_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_purchase_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "list_entries_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["household_id", "id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          household_id: string;
          id: string;
          last_test_at: string | null;
          notify_added: boolean;
          p256dh: string;
          session_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          household_id: string;
          id?: string;
          last_test_at?: string | null;
          notify_added?: boolean;
          p256dh: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          household_id?: string;
          id?: string;
          last_test_at?: string | null;
          notify_added?: boolean;
          p256dh?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      reminder_runs: {
        Row: {
          claimed_at: string;
          failed: number | null;
          finished_at: string | null;
          household_id: string;
          id: string;
          local_day: string;
          outcome: string | null;
          sent: number | null;
        };
        ComputedFields: never;
        Insert: {
          claimed_at?: string;
          failed?: number | null;
          finished_at?: string | null;
          household_id: string;
          id?: string;
          local_day: string;
          outcome?: string | null;
          sent?: number | null;
        };
        Update: {
          claimed_at?: string;
          failed?: number | null;
          finished_at?: string | null;
          household_id?: string;
          id?: string;
          local_day?: string;
          outcome?: string | null;
          sent?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "reminder_runs_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      restock_events: {
        Row: {
          bought_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          item_id: string;
          list_entry_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          bought_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          item_id: string;
          list_entry_id?: string | null;
        };
        Update: {
          bought_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          item_id?: string;
          list_entry_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "restock_events_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "restock_events_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "restock_events_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_purchase_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "restock_events_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["household_id", "id"];
          },
          {
            foreignKeyName: "restock_events_list_entry_id_fkey";
            columns: ["list_entry_id"];
            isOneToOne: false;
            referencedRelation: "list_entries";
            referencedColumns: ["id"];
          },
        ];
      };
      tag_taps: {
        Row: {
          added: boolean;
          household_id: string;
          id: string;
          item_id: string;
          tag_id: string | null;
          tapped_at: string;
          tapped_by: string | null;
          via: string;
        };
        ComputedFields: never;
        Insert: {
          added: boolean;
          household_id: string;
          id?: string;
          item_id: string;
          tag_id?: string | null;
          tapped_at?: string;
          tapped_by?: string | null;
          via: string;
        };
        Update: {
          added?: boolean;
          household_id?: string;
          id?: string;
          item_id?: string;
          tag_id?: string | null;
          tapped_at?: string;
          tapped_by?: string | null;
          via?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tag_taps_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tag_taps_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "tag_taps_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_purchase_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "tag_taps_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["household_id", "id"];
          },
          {
            foreignKeyName: "tag_taps_tag_fkey";
            columns: ["household_id", "tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["household_id", "tag_id"];
          },
        ];
      };
      tags: {
        Row: {
          created_at: string;
          created_by: string | null;
          household_id: string;
          item_id: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          item_id: string;
          tag_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          item_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tags_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tags_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "tags_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "item_purchase_history";
            referencedColumns: ["household_id", "item_id"];
          },
          {
            foreignKeyName: "tags_item_fkey";
            columns: ["household_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["household_id", "id"];
          },
        ];
      };
    };
    Views: {
      item_history: {
        Row: {
          hidden_at: string | null;
          household_id: string;
          item_id: string;
          last_added_at: string | null;
          last_bought_at: string | null;
          name: string;
          times_bought_90d: number | null;
        };
        ComputedFields: never;
        Insert: {
          hidden_at?: string | null;
          household_id?: string | null;
          item_id?: string | null;
          last_added_at?: never;
          last_bought_at?: never;
          name?: string | null;
          times_bought_90d?: never;
        };
        Update: {
          hidden_at?: string | null;
          household_id?: string | null;
          item_id?: string | null;
          last_added_at?: never;
          last_bought_at?: never;
          name?: string | null;
          times_bought_90d?: never;
        };
        Relationships: [
          {
            foreignKeyName: "items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      item_purchase_history: {
        Row: {
          category: string | null;
          household_id: string;
          item_id: string;
          last_quantity: number | null;
          name: string;
          package_size: string | null;
          recent_purchases: string[] | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      accept_household_invite: { Args: { code: string }; Returns: string };
      add_from_token: { Args: { input: string; key: string }; Returns: string };
      add_tag: { Args: { tag: string }; Returns: string };
      add_tag_from_token: {
        Args: { key: string; tag: string };
        Returns: string;
      };
      check_off_list_entry: { Args: { entry_id: string }; Returns: undefined };
      claim_added_notifications: { Args: { key: string }; Returns: Json };
      claim_push_test: {
        Args: Record<PropertyKey, never>;
        Returns: {
          auth: string;
          endpoint: string;
          p256dh: string;
        }[];
      };
      claim_reminder: {
        Args: { day: string; household: string; key: string };
        Returns: Json;
      };
      create_access_key: { Args: { key_name: string }; Returns: string };
      create_household_invite: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      delete_push_subscription: {
        Args: { endpoint: string };
        Returns: undefined;
      };
      delete_session_push_subscriptions: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      finish_reminder: {
        Args: {
          failed: number;
          gone: string[];
          key: string;
          outcome: string;
          run: string;
          sent: number;
        };
        Returns: undefined;
      };
      household_invite_preview: {
        Args: { code: string };
        Returns: {
          household_name: string;
          invited_by: string;
          status: string;
        }[];
      };
      household_members_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          is_you: boolean;
          joined_at: string;
          role: string;
          user_id: string;
        }[];
      };
      leave_household: { Args: Record<PropertyKey, never>; Returns: undefined };
      reminder_households: { Args: { key: string }; Returns: Json };
      remove_household_member: { Args: { person: string }; Returns: undefined };
      revoke_access_key: { Args: { key_id: string }; Returns: undefined };
      revoke_household_invite: { Args: { invite: string }; Returns: undefined };
      save_push_subscription: {
        Args: { auth: string; endpoint: string; p256dh: string };
        Returns: string;
      };
      set_push_notify_added: {
        Args: { enabled: boolean; subscription: string };
        Returns: undefined;
      };
      uncheck_list_entry: { Args: { entry_id: string }; Returns: undefined };
      update_household_settings: {
        Args: { household: string; people?: number; zone?: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
