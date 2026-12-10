export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      admin_audit_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string;
          changed_sections: string[];
          created_at: string;
          id: number;
          resource_id: string;
          resource_label: string;
          resource_type: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id: string;
          changed_sections?: string[];
          created_at?: string;
          id?: never;
          resource_id: string;
          resource_label?: string;
          resource_type: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string;
          changed_sections?: string[];
          created_at?: string;
          id?: never;
          resource_id?: string;
          resource_label?: string;
          resource_type?: string;
        };
        Relationships: [];
      };
      admins: {
        Row: {
          created_at: string;
          created_by: string | null;
          display_name: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          display_name?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          display_name?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      availability: {
        Row: {
          data: NonNullable<Json>;
          id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          data: NonNullable<Json>;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          data?: NonNullable<Json>;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      catalog_metadata: {
        Row: {
          id: string;
          storefront_write_xid: unknown;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          storefront_write_xid?: unknown;
          updated_at?: string;
          version?: number;
        };
        Update: {
          id?: string;
          storefront_write_xid?: unknown;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          kind: Database['public']['Enums']['product_kind'];
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          kind: Database['public']['Enums']['product_kind'];
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          kind?: Database['public']['Enums']['product_kind'];
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      families: {
        Row: {
          active: boolean;
          attributes: NonNullable<Json>;
          base_price: number;
          category_id: string;
          cover_detail_path: string | null;
          cover_path: string | null;
          cover_thumb_path: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          featured: boolean;
          id: string;
          kind: Database['public']['Enums']['product_kind'];
          name: string;
          prep_days: number;
          price_is_reference: boolean;
          production_points: number;
          sale_unit: string;
          sku: string | null;
          slug: string;
          sort_order: number;
          starting_at: boolean;
          stock_count: number | null;
          stock_status: Database['public']['Enums']['catalog_stock_status'];
          tags: string[];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          base_price?: number;
          category_id: string;
          cover_detail_path?: string | null;
          cover_path?: string | null;
          cover_thumb_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          featured?: boolean;
          id?: string;
          kind?: Database['public']['Enums']['product_kind'];
          name: string;
          prep_days?: number;
          price_is_reference?: boolean;
          production_points?: number;
          sale_unit?: string;
          sku?: string | null;
          slug: string;
          sort_order?: number;
          starting_at?: boolean;
          stock_count?: number | null;
          stock_status?: Database['public']['Enums']['catalog_stock_status'];
          tags?: string[];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          base_price?: number;
          category_id?: string;
          cover_detail_path?: string | null;
          cover_path?: string | null;
          cover_thumb_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          featured?: boolean;
          id?: string;
          kind?: Database['public']['Enums']['product_kind'];
          name?: string;
          prep_days?: number;
          price_is_reference?: boolean;
          production_points?: number;
          sale_unit?: string;
          sku?: string | null;
          slug?: string;
          sort_order?: number;
          starting_at?: boolean;
          stock_count?: number | null;
          stock_status?: Database['public']['Enums']['catalog_stock_status'];
          tags?: string[];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'families_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      family_price_tiers: {
        Row: {
          created_at: string;
          created_by: string | null;
          family_id: string;
          id: string;
          label: string | null;
          min_qty: number;
          unit_price: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          family_id: string;
          id?: string;
          label?: string | null;
          min_qty: number;
          unit_price: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          family_id?: string;
          id?: string;
          label?: string | null;
          min_qty?: number;
          unit_price?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'family_price_tiers_family_id_fkey';
            columns: ['family_id'];
            isOneToOne: false;
            referencedRelation: 'families';
            referencedColumns: ['id'];
          },
        ];
      };
      legal_consents: {
        Row: {
          accepted_at: string;
          accepted_via: string;
          context: string;
          customer_name: string;
          customer_phone: string;
          id: string;
          policy_version: string;
          privacy_accepted: boolean;
          terms_accepted: boolean;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string;
          accepted_via?: string;
          context: string;
          customer_name?: string;
          customer_phone?: string;
          id?: string;
          policy_version?: string;
          privacy_accepted: boolean;
          terms_accepted: boolean;
          user_id?: string | null;
        };
        Update: {
          accepted_at?: string;
          accepted_via?: string;
          context?: string;
          customer_name?: string;
          customer_phone?: string;
          id?: string;
          policy_version?: string;
          privacy_accepted?: boolean;
          terms_accepted?: boolean;
          user_id?: string | null;
        };
        Relationships: [];
      };
      product_popularity: {
        Row: {
          product_slug: string;
          score: number | null;
          units_added: number;
          units_completed: number;
          updated_at: string;
          views: number;
        };
        ComputedFields: never;
        Insert: {
          product_slug: string;
          score?: never;
          units_added?: number;
          units_completed?: number;
          updated_at?: string;
          views?: number;
        };
        Update: {
          product_slug?: string;
          score?: never;
          units_added?: number;
          units_completed?: number;
          updated_at?: string;
          views?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'product_popularity_product_slug_fkey';
            columns: ['product_slug'];
            isOneToOne: true;
            referencedRelation: 'families';
            referencedColumns: ['slug'];
          },
        ];
      };
      site_settings: {
        Row: {
          data: NonNullable<Json>;
          id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          data?: NonNullable<Json>;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          data?: NonNullable<Json>;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      variant_price_tiers: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          label: string | null;
          min_qty: number;
          unit_price: number;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          label?: string | null;
          min_qty: number;
          unit_price: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          label?: string | null;
          min_qty?: number;
          unit_price?: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'variant_price_tiers_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants';
            referencedColumns: ['id'];
          },
        ];
      };
      variants: {
        Row: {
          active: boolean;
          attributes: NonNullable<Json>;
          base_price: number | null;
          color_hex: string | null;
          created_at: string;
          created_by: string | null;
          detail_path: string | null;
          family_id: string;
          id: string;
          image_path: string | null;
          name: string;
          prep_days: number | null;
          price_is_reference: boolean;
          production_points: number | null;
          sku: string | null;
          slug: string;
          sort_order: number;
          stock_count: number | null;
          stock_status: Database['public']['Enums']['catalog_stock_status'];
          thumb_path: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          base_price?: number | null;
          color_hex?: string | null;
          created_at?: string;
          created_by?: string | null;
          detail_path?: string | null;
          family_id: string;
          id?: string;
          image_path?: string | null;
          name: string;
          prep_days?: number | null;
          price_is_reference?: boolean;
          production_points?: number | null;
          sku?: string | null;
          slug: string;
          sort_order?: number;
          stock_count?: number | null;
          stock_status?: Database['public']['Enums']['catalog_stock_status'];
          thumb_path?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          base_price?: number | null;
          color_hex?: string | null;
          created_at?: string;
          created_by?: string | null;
          detail_path?: string | null;
          family_id?: string;
          id?: string;
          image_path?: string | null;
          name?: string;
          prep_days?: number | null;
          price_is_reference?: boolean;
          production_points?: number | null;
          sku?: string | null;
          slug?: string;
          sort_order?: number;
          stock_count?: number | null;
          stock_status?: Database['public']['Enums']['catalog_stock_status'];
          thumb_path?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'variants_family_id_fkey';
            columns: ['family_id'];
            isOneToOne: false;
            referencedRelation: 'families';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_catalog_image_batch_v1: {
        Args: { batch_id: string; operation: string };
        Returns: boolean;
      };
      admin_change_catalog_state_v1: {
        Args: {
          confirmation: string;
          expected_version: number;
          family_slug: string;
          operation: string;
        };
        Returns: number;
      };
      admin_delete_catalog_family: {
        Args: { family_slug: string };
        Returns: boolean;
      };
      admin_edit_catalog_v1: {
        Args: {
          expected_version: number;
          payload: Json;
          previous_slug: string;
        };
        Returns: {
          content_version: number;
          id: string;
          slug: string;
        }[];
      };
      admin_get_catalog_image_v1: {
        Args: { family_slug: string; variant_slug: string };
        Returns: Json;
      };
      admin_get_catalog_v1: { Args: { family_slug: string }; Returns: Json };
      admin_get_dashboard_v1: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_get_storefront_document_v1: {
        Args: { target: string };
        Returns: Json;
      };
      admin_list_audit_v1: { Args: { before_id?: number }; Returns: Json };
      admin_prune_catalog_images_v1: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      admin_save_catalog_family: {
        Args: { payload: Json };
        Returns: {
          id: string;
          slug: string;
        }[];
      };
      admin_save_catalog_family_v1: {
        Args: { expected_version: number; payload: Json };
        Returns: {
          content_version: number;
          id: string;
          slug: string;
        }[];
      };
      admin_save_cover_v1: {
        Args: { batch_id: string; copy: Json; expected_version: number };
        Returns: number;
      };
      admin_save_delivery_v1: {
        Args: {
          expected_version: number;
          schedule_payload: Json;
          settings_payload: Json;
        };
        Returns: number;
      };
      admin_save_storefront_document_v1: {
        Args: { expected_version: number; payload: Json; target: string };
        Returns: number;
      };
      admin_set_catalog_images_v1: {
        Args: {
          batch_id: string;
          expected_version: number;
          family_slug: string;
          variant_slug: string;
        };
        Returns: number;
      };
      admin_set_family_order_v1: {
        Args: {
          category_slug: string;
          expected_version: number;
          family_slugs: string[];
        };
        Returns: number;
      };
      admin_totp_unused_v1: {
        Args: { p_consume: boolean; p_digest: string };
        Returns: boolean;
      };
      can_admin_write: { Args: Record<PropertyKey, never>; Returns: boolean };
      can_manage_catalog_image_v1: {
        Args: { object_path: string; operation: string };
        Returns: boolean;
      };
      get_public_storefront_snapshot_v1: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      is_aal2: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_current_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_family_public: {
        Args: { target_family_id: string };
        Returns: boolean;
      };
      is_variant_public: {
        Args: { target_variant_id: string };
        Returns: boolean;
      };
      record_legal_consent_v1: {
        Args: {
          client_hash: string;
          consent_context: string;
          request_id: string;
        };
        Returns: string;
      };
      record_product_popularity: {
        Args: { p_action: string; p_product_slug: string; p_quantity?: number };
        Returns: undefined;
      };
    };
    Enums: {
      catalog_stock_status:
        | 'in_stock'
        | 'low_stock'
        | 'out_of_stock'
        | 'made_to_order'
        | 'check_availability';
      product_kind: 'material' | 'bouquet' | 'gift';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  'public'
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      catalog_stock_status: [
        'in_stock',
        'low_stock',
        'out_of_stock',
        'made_to_order',
        'check_availability',
      ],
      product_kind: ['material', 'bouquet', 'gift'],
    },
  },
} as const;
