export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      agent_act_additional_rows: {
        Row: {
          amount: number | null
          created_at: string
          description: string | null
          id: string
          report_id: string
          row_number: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          description?: string | null
          id?: string
          report_id: string
          row_number: number
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          description?: string | null
          id?: string
          report_id?: string
          row_number?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_act_additional_rows_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "agent_act_report_data"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_act_calculation_rows: {
        Row: {
          act_amount: number | null
          check_amount: number | null
          created_at: string
          formula: string | null
          id: string
          remainder_after_tax: number | null
          report_id: string
          row_number: number
          salary_with_commission: number | null
          tax_7_percent: number | null
          transfer_date: string | null
          transferred_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          act_amount?: number | null
          check_amount?: number | null
          created_at?: string
          formula?: string | null
          id?: string
          remainder_after_tax?: number | null
          report_id: string
          row_number: number
          salary_with_commission?: number | null
          tax_7_percent?: number | null
          transfer_date?: string | null
          transferred_amount?: number | null
          updated_at?: string
        }
        Update: {
          act_amount?: number | null
          check_amount?: number | null
          created_at?: string
          formula?: string | null
          id?: string
          remainder_after_tax?: number | null
          report_id?: string
          row_number?: number
          salary_with_commission?: number | null
          tax_7_percent?: number | null
          transfer_date?: string | null
          transferred_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_act_calculation_rows_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "agent_act_report_data"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_act_report_data: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          month: number
          organization_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          month: number
          organization_id: string
          updated_at?: string
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          month?: number
          organization_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      agent_expense_transfers: {
        Row: {
          created_at: string
          created_by: string
          organization_id: string
          report_id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          organization_id: string
          report_id: string
          request_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          organization_id?: string
          report_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_expense_transfers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_expense_transfers_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "agent_report_data"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_expense_transfers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_report_data: {
        Row: {
          company_address: string | null
          company_name: string
          company_phone: string | null
          contract_date: string
          contract_number: string
          created_at: string
          created_by: string | null
          id: string
          month: number
          organization_id: string
          period_end: string
          period_start: string
          recipient_name: string | null
          recipient_position: string | null
          report_number: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          company_address?: string | null
          company_name: string
          company_phone?: string | null
          contract_date: string
          contract_number: string
          created_at?: string
          created_by?: string | null
          id?: string
          month: number
          organization_id: string
          period_end: string
          period_start: string
          recipient_name?: string | null
          recipient_position?: string | null
          report_number: string
          updated_at?: string
          year: number
        }
        Update: {
          company_address?: string | null
          company_name?: string
          company_phone?: string | null
          contract_date?: string
          contract_number?: string
          created_at?: string
          created_by?: string | null
          id?: string
          month?: number
          organization_id?: string
          period_end?: string
          period_start?: string
          recipient_name?: string | null
          recipient_position?: string | null
          report_number?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      agent_report_rows: {
        Row: {
          amount: number | null
          contractor: string | null
          created_at: string
          formula: string | null
          id: string
          invoice_number: string | null
          report_id: string
          row_number: number
          tmc: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          contractor?: string | null
          created_at?: string
          formula?: string | null
          id?: string
          invoice_number?: string | null
          report_id: string
          row_number: number
          tmc?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          contractor?: string | null
          created_at?: string
          formula?: string | null
          id?: string
          invoice_number?: string | null
          report_id?: string
          row_number?: number
          tmc?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_report_rows_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "agent_report_data"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_report_uu_data: {
        Row: {
          company_address: string | null
          company_name: string
          company_phone: string | null
          contract_date: string
          contract_number: string
          created_at: string
          created_by: string | null
          id: string
          month: number
          organization_id: string
          period_end: string
          period_start: string
          recipient_name: string | null
          recipient_position: string | null
          report_number: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          company_address?: string | null
          company_name: string
          company_phone?: string | null
          contract_date: string
          contract_number: string
          created_at?: string
          created_by?: string | null
          id?: string
          month: number
          organization_id: string
          period_end: string
          period_start: string
          recipient_name?: string | null
          recipient_position?: string | null
          report_number: string
          updated_at?: string
          year: number
        }
        Update: {
          company_address?: string | null
          company_name?: string
          company_phone?: string | null
          contract_date?: string
          contract_number?: string
          created_at?: string
          created_by?: string | null
          id?: string
          month?: number
          organization_id?: string
          period_end?: string
          period_start?: string
          recipient_name?: string | null
          recipient_position?: string | null
          report_number?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      agent_report_uu_rows: {
        Row: {
          amount: number | null
          contractor: string | null
          created_at: string
          formula: string | null
          id: string
          invoice_number: string | null
          report_id: string
          row_number: number
          tmc: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          contractor?: string | null
          created_at?: string
          formula?: string | null
          id?: string
          invoice_number?: string | null
          report_id: string
          row_number: number
          tmc?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          contractor?: string | null
          created_at?: string
          formula?: string | null
          id?: string
          invoice_number?: string | null
          report_id?: string
          row_number?: number
          tmc?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_report_uu_rows_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "agent_report_uu_data"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_action_proposals: {
        Row: {
          canonical_hash: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          confirmed_payload: Json | null
          created_at: string
          expires_at: string
          id: string
          organization_id: string
          payload: NonNullable<Json>
          request_id: string
          request_updated_at: string | null
          task_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canonical_hash?: never
          confirmed_at?: string | null
          confirmed_by?: string | null
          confirmed_payload?: Json | null
          created_at?: string
          expires_at?: string
          id?: string
          organization_id: string
          payload: NonNullable<Json>
          request_id: string
          request_updated_at?: string | null
          task_id?: string | null
          user_id: string
        }
        Update: {
          canonical_hash?: never
          confirmed_at?: string | null
          confirmed_by?: string | null
          confirmed_payload?: Json | null
          created_at?: string
          expires_at?: string
          id?: string
          organization_id?: string
          payload?: NonNullable<Json>
          request_id?: string
          request_updated_at?: string | null
          task_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_action_proposals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_action_proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_action_proposals_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_analytics_reports: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          id: string
          model: string | null
          organization_id: string
          period_from: string
          period_to: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          model?: string | null
          organization_id: string
          period_from: string
          period_to: string
          summary?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          model?: string | null
          organization_id?: string
          period_from?: string
          period_to?: string
          summary?: string | null
        }
        Relationships: []
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          request_id: string | null
          request_scoped: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          request_id?: string | null
          request_scoped?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          request_id?: string | null
          request_scoped?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_day_briefs: {
        Row: {
          brief_date: string
          buckets: NonNullable<Json>
          created_at: string
          created_by: string | null
          created_by_name: string | null
          generated_at: string
          id: string
          metrics: NonNullable<Json>
          narrative: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          brief_date: string
          buckets?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          generated_at?: string
          id?: string
          metrics?: NonNullable<Json>
          narrative?: string | null
          organization_id: string
        }
        Update: {
          brief_date?: string
          buckets?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          generated_at?: string
          id?: string
          metrics?: NonNullable<Json>
          narrative?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_day_briefs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_executive_digest_history: {
        Row: {
          body: string
          local_day: string
          organization_id: string
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          local_day: string
          organization_id: string
          queued_at?: string
        }
        Update: {
          body?: string
          local_day?: string
          organization_id?: string
          queued_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_executive_digest_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_access: {
        Row: {
          allowed: boolean
          domain: string
          organization_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          domain: string
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          domain?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_access_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_features: {
        Row: {
          domain: string
          enabled: boolean
          organization_id: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          domain: string
          enabled: boolean
          organization_id: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          domain?: string
          enabled?: boolean
          organization_id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_features_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_instructions: {
        Row: {
          content: string
          created_at: string
          created_by: string
          domain: string
          organization_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by: string
          domain: string
          organization_id: string
          version: number
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          domain?: string
          organization_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_instructions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_knowledge: {
        Row: {
          content: string
          created_at: string
          created_by: string
          id: string
          organization_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by: string
          id?: string
          organization_id: string
          title: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_knowledge_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_limits: {
        Row: {
          lovable_budget_micro_usd: number
          monthly_budget_micro_usd: number
          organization_id: string
          updated_at: string
          user_budget_micro_usd: number
        }
        ComputedFields: never
        Insert: {
          lovable_budget_micro_usd?: number
          monthly_budget_micro_usd: number
          organization_id: string
          updated_at?: string
          user_budget_micro_usd: number
        }
        Update: {
          lovable_budget_micro_usd?: number
          monthly_budget_micro_usd?: number
          organization_id?: string
          updated_at?: string
          user_budget_micro_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_limits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_profiles: {
        Row: {
          input_micro_usd_per_million: number
          max_output_tokens: number
          model: string
          organization_id: string
          output_micro_usd_per_million: number
          profile: string
          provider: string
        }
        ComputedFields: never
        Insert: {
          input_micro_usd_per_million: number
          max_output_tokens: number
          model: string
          organization_id: string
          output_micro_usd_per_million: number
          profile: string
          provider: string
        }
        Update: {
          input_micro_usd_per_million?: number
          max_output_tokens?: number
          model?: string
          organization_id?: string
          output_micro_usd_per_million?: number
          profile?: string
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_intelligence_usage: {
        Row: {
          charged_micro_usd: number
          created_at: string
          finished_at: string | null
          id: string
          input_rate: number
          input_tokens: number | null
          model: string
          organization_id: string
          output_rate: number
          output_tokens: number | null
          period_start: string
          profile: string
          provider: string
          reserved_micro_usd: number
          status: string
          tool_fee_micro_usd: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          charged_micro_usd: number
          created_at?: string
          finished_at?: string | null
          id?: string
          input_rate: number
          input_tokens?: number | null
          model: string
          organization_id: string
          output_rate: number
          output_tokens?: number | null
          period_start: string
          profile: string
          provider: string
          reserved_micro_usd: number
          status: string
          tool_fee_micro_usd?: number
          user_id: string
        }
        Update: {
          charged_micro_usd?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          input_rate?: number
          input_tokens?: number | null
          model?: string
          organization_id?: string
          output_rate?: number
          output_tokens?: number | null
          period_start?: string
          profile?: string
          provider?: string
          reserved_micro_usd?: number
          status?: string
          tool_fee_micro_usd?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_intelligence_usage_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_invoice_validation_cache: {
        Row: {
          created_at: string
          created_by: string
          extracted: NonNullable<Json>
          extraction_version: string
          organization_id: string
          request_id: string
          source_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          extracted: NonNullable<Json>
          extraction_version: string
          organization_id: string
          request_id: string
          source_hash: string
        }
        Update: {
          created_at?: string
          created_by?: string
          extracted?: NonNullable<Json>
          extraction_version?: string
          organization_id?: string
          request_id?: string
          source_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_invoice_validation_cache_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_invoice_validation_cache_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_procurement_jobs: {
        Row: {
          created_at: string
          error: string | null
          id: string
          lease_until: string | null
          organization_id: string
          public_query: string
          request_id: string
          result: NonNullable<Json>
          status: string
          step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          lease_until?: string | null
          organization_id: string
          public_query?: string
          request_id: string
          result?: NonNullable<Json>
          status?: string
          step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          lease_until?: string | null
          organization_id?: string
          public_query?: string
          request_id?: string
          result?: NonNullable<Json>
          status?: string
          step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_procurement_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_procurement_jobs_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_report_delivery_settings: {
        Row: {
          enabled: boolean
          max_group_id: string | null
          organization_id: string
          report_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          max_group_id?: string | null
          organization_id: string
          report_type: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          max_group_id?: string | null
          organization_id?: string
          report_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_report_delivery_settings_max_group_id_fkey"
            columns: ["max_group_id"]
            isOneToOne: false
            referencedRelation: "max_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_report_delivery_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          new_values: Json | null
          old_values: Json | null
          organization_id: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          all_day: boolean
          assignee_id: string | null
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string | null
          event_type: string | null
          id: string
          organization_id: string
          priority: string | null
          request_id: string | null
          start_date: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          assignee_id?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          event_type?: string | null
          id?: string
          organization_id: string
          priority?: string | null
          request_id?: string | null
          start_date: string
          title: string
          updated_at?: string
        }
        Update: {
          all_day?: boolean
          assignee_id?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          event_type?: string | null
          id?: string
          organization_id?: string
          priority?: string | null
          request_id?: string | null
          start_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      classification_rules: {
        Row: {
          created_at: string | null
          doc_type: string | null
          id: string
          organization_id: string
          pattern: string
          section_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          doc_type?: string | null
          id?: string
          organization_id: string
          pattern: string
          section_name: string
        }
        Update: {
          created_at?: string | null
          doc_type?: string | null
          id?: string
          organization_id?: string
          pattern?: string
          section_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "classification_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      client_error_logs: {
        Row: {
          context: Json | null
          created_at: string
          id: string
          message: string
          organization_id: string | null
          severity: string
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string
          id?: string
          message: string
          organization_id?: string | null
          severity?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string
          id?: string
          message?: string
          organization_id?: string | null
          severity?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      client_invitations: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          id: string
          name: string
          organization_id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          expires_at?: string
          id?: string
          name: string
          organization_id: string
          token?: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          id?: string
          name?: string
          organization_id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          company_name: string | null
          created_at: string
          created_by: string | null
          email: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          joined_at: string
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string | null
          organization_id: string
          pinned: boolean | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          organization_id: string
          pinned?: boolean | null
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          organization_id?: string
          pinned?: boolean | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_automation_events: {
        Row: {
          agent: string
          created_at: string
          entity_id: string | null
          event_key: string
          id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          agent: string
          created_at?: string
          entity_id?: string | null
          event_key: string
          id?: string
          organization_id: string
        }
        Update: {
          agent?: string
          created_at?: string
          entity_id?: string | null
          event_key?: string
          id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_automation_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_cost_entries: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          entry_date: string
          id: string
          invoice_slot: number | null
          kind: string
          organization_id: string
          reference: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          entry_date: string
          id?: string
          invoice_slot?: number | null
          kind: string
          organization_id: string
          reference: string
          request_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          entry_date?: string
          id?: string
          invoice_slot?: number | null
          kind?: string
          organization_id?: string
          reference?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_cost_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_cost_entries_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      deadline_reminder_settings: {
        Row: {
          created_at: string
          days_before: number
          id: string
          is_enabled: boolean
          notify_applicant: boolean
          notify_executor: boolean
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          days_before?: number
          id?: string
          is_enabled?: boolean
          notify_applicant?: boolean
          notify_executor?: boolean
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          days_before?: number
          id?: string
          is_enabled?: boolean
          notify_applicant?: boolean
          notify_executor?: boolean
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deadline_reminder_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      deadstock_items: {
        Row: {
          arrived_at: string | null
          buyer: string | null
          created_at: string
          created_by: string | null
          description: string | null
          document_urls: string[] | null
          id: string
          invoice_number: string | null
          name: string
          organization_id: string
          part_number: string | null
          photo_urls: string[] | null
          price: number
          qty: number
          responsible_user_id: string | null
          shipped_at: string | null
          sold_at: string | null
          status: string
          tk: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrived_at?: string | null
          buyer?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_urls?: string[] | null
          id?: string
          invoice_number?: string | null
          name: string
          organization_id: string
          part_number?: string | null
          photo_urls?: string[] | null
          price?: number
          qty?: number
          responsible_user_id?: string | null
          shipped_at?: string | null
          sold_at?: string | null
          status?: string
          tk?: string | null
          updated_at?: string
        }
        Update: {
          arrived_at?: string | null
          buyer?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_urls?: string[] | null
          id?: string
          invoice_number?: string | null
          name?: string
          organization_id?: string
          part_number?: string | null
          photo_urls?: string[] | null
          price?: number
          qty?: number
          responsible_user_id?: string | null
          shipped_at?: string | null
          sold_at?: string | null
          status?: string
          tk?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deadstock_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string | null
          head_user_id: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          parent_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          head_user_id?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          parent_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          head_user_id?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          parent_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departments_head_user_id_fkey"
            columns: ["head_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      device_push_tokens: {
        Row: {
          auth: string | null
          created_at: string
          device_name: string | null
          fail_count: number
          id: string
          last_success_at: string | null
          organization_id: string | null
          p256dh: string | null
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth?: string | null
          created_at?: string
          device_name?: string | null
          fail_count?: number
          id?: string
          last_success_at?: string | null
          organization_id?: string | null
          p256dh?: string | null
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string | null
          created_at?: string
          device_name?: string | null
          fail_count?: number
          id?: string
          last_success_at?: string | null
          organization_id?: string | null
          p256dh?: string | null
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      director_invoice_decisions: {
        Row: {
          action: string
          comment: string | null
          decided_at: string
          decided_by: string | null
          document_path: string | null
          id: string
          notification_id: string | null
          organization_id: string
          request_id: string
          signer_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          comment?: string | null
          decided_at?: string
          decided_by?: string | null
          document_path?: string | null
          id?: string
          notification_id?: string | null
          organization_id: string
          request_id: string
          signer_name: string
        }
        Update: {
          action?: string
          comment?: string | null
          decided_at?: string
          decided_by?: string | null
          document_path?: string | null
          id?: string
          notification_id?: string | null
          organization_id?: string
          request_id?: string
          signer_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "director_invoice_decisions_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notification_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "director_invoice_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "director_invoice_decisions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          brand: string
          comment: string | null
          created_at: string
          current_object_id: string | null
          id: string
          model: string
          organization_id: string
          plate_number: string | null
          responsible_name: string | null
          updated_at: string
          vin: string | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          brand: string
          comment?: string | null
          created_at?: string
          current_object_id?: string | null
          id?: string
          model: string
          organization_id: string
          plate_number?: string | null
          responsible_name?: string | null
          updated_at?: string
          vin?: string | null
          year?: number | null
        }
        Update: {
          brand?: string
          comment?: string | null
          created_at?: string
          current_object_id?: string | null
          id?: string
          model?: string
          organization_id?: string
          plate_number?: string | null
          responsible_name?: string | null
          updated_at?: string
          vin?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_current_object_id_fkey"
            columns: ["current_object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_element_deadstock: {
        Row: {
          actual_sale_price: number | null
          article: string | null
          buyer: string | null
          compatibility: string | null
          created_at: string
          created_by: string | null
          cross_numbers: string[]
          filter_element_id: string | null
          id: string
          is_archived: boolean
          manufacturer: string | null
          market_price: number | null
          name: string
          notes: string | null
          organization_id: string
          quantity: number
          sale_comment: string | null
          sold_at: string | null
          status: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_sale_price?: number | null
          article?: string | null
          buyer?: string | null
          compatibility?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          filter_element_id?: string | null
          id?: string
          is_archived?: boolean
          manufacturer?: string | null
          market_price?: number | null
          name: string
          notes?: string | null
          organization_id: string
          quantity?: number
          sale_comment?: string | null
          sold_at?: string | null
          status?: string
          unit?: string
          updated_at?: string
        }
        Update: {
          actual_sale_price?: number | null
          article?: string | null
          buyer?: string | null
          compatibility?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          filter_element_id?: string | null
          id?: string
          is_archived?: boolean
          manufacturer?: string | null
          market_price?: number | null
          name?: string
          notes?: string | null
          organization_id?: string
          quantity?: number
          sale_comment?: string | null
          sold_at?: string | null
          status?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_element_deadstock_filter_element_id_fkey"
            columns: ["filter_element_id"]
            isOneToOne: false
            referencedRelation: "filter_elements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_deadstock_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_element_equipment: {
        Row: {
          created_at: string
          equipment_id: string
          filter_element_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          equipment_id: string
          filter_element_id: string
          id?: string
        }
        Update: {
          created_at?: string
          equipment_id?: string
          filter_element_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_element_equipment_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_equipment_filter_element_id_fkey"
            columns: ["filter_element_id"]
            isOneToOne: false
            referencedRelation: "filter_elements"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_element_movements: {
        Row: {
          comment: string | null
          created_at: string
          created_by: string | null
          document_number: string | null
          equipment_id: string | null
          filter_element_id: string
          from_location: string | null
          id: string
          object_id: string | null
          organization_id: string
          quantity: number
          reason: string | null
          receipt_date: string | null
          request_id: string | null
          responsible_user_id: string | null
          supplier: string | null
          to_location: string | null
          type: string
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          document_number?: string | null
          equipment_id?: string | null
          filter_element_id: string
          from_location?: string | null
          id?: string
          object_id?: string | null
          organization_id: string
          quantity: number
          reason?: string | null
          receipt_date?: string | null
          request_id?: string | null
          responsible_user_id?: string | null
          supplier?: string | null
          to_location?: string | null
          type: string
          unit_price?: number | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          document_number?: string | null
          equipment_id?: string | null
          filter_element_id?: string
          from_location?: string | null
          id?: string
          object_id?: string | null
          organization_id?: string
          quantity?: number
          reason?: string | null
          receipt_date?: string | null
          request_id?: string | null
          responsible_user_id?: string | null
          supplier?: string | null
          to_location?: string | null
          type?: string
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "filter_element_movements_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_movements_filter_element_id_fkey"
            columns: ["filter_element_id"]
            isOneToOne: false
            referencedRelation: "filter_elements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_movements_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "filter_element_movements_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_elements: {
        Row: {
          article: string | null
          created_at: string
          created_by: string | null
          cross_numbers: string[]
          id: string
          manufacturer: string | null
          min_stock: number
          name: string
          notes: string | null
          organization_id: string
          photo_url: string | null
          storage_location: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          id?: string
          manufacturer?: string | null
          min_stock?: number
          name: string
          notes?: string | null
          organization_id: string
          photo_url?: string | null
          storage_location?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          article?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          id?: string
          manufacturer?: string | null
          min_stock?: number
          name?: string
          notes?: string | null
          organization_id?: string
          photo_url?: string | null
          storage_location?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_elements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      kp_supplier_prices: {
        Row: {
          created_at: string
          id: string
          kp_supplier_id: string
          match_type: string | null
          material_item_id: string
          price: number | null
          total_price: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kp_supplier_id: string
          match_type?: string | null
          material_item_id: string
          price?: number | null
          total_price?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          kp_supplier_id?: string
          match_type?: string | null
          material_item_id?: string
          price?: number | null
          total_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "kp_supplier_prices_kp_supplier_id_fkey"
            columns: ["kp_supplier_id"]
            isOneToOne: false
            referencedRelation: "kp_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kp_supplier_prices_material_item_id_fkey"
            columns: ["material_item_id"]
            isOneToOne: false
            referencedRelation: "material_statement_items"
            referencedColumns: ["id"]
          },
        ]
      }
      kp_suppliers: {
        Row: {
          created_at: string
          created_by: string | null
          file_name: string
          file_type: string
          file_url: string | null
          folder_id: string
          id: string
          organization_id: string
          status: string
          supplier_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          file_name: string
          file_type?: string
          file_url?: string | null
          folder_id: string
          id?: string
          organization_id: string
          status?: string
          supplier_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_type?: string
          file_url?: string | null
          folder_id?: string
          id?: string
          organization_id?: string
          status?: string
          supplier_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kp_suppliers_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "material_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kp_suppliers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      linked_requests: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          linked_request_id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          linked_request_id: string
          request_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          linked_request_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linked_requests_linked_request_id_fkey"
            columns: ["linked_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linked_requests_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      material_folders: {
        Row: {
          created_at: string
          id: string
          name: string
          object_id: string
          organization_id: string
          section_id: string | null
          sort_order: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          object_id: string
          organization_id: string
          section_id?: string | null
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          object_id?: string
          organization_id?: string
          section_id?: string | null
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_folders_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "material_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_folders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_folders_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "material_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      material_objects: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
          year?: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "material_objects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      material_sections: {
        Row: {
          created_at: string
          id: string
          name: string
          object_id: string
          organization_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          object_id: string
          organization_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          object_id?: string
          organization_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_sections_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "material_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_sections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      material_statement_items: {
        Row: {
          confidence: number | null
          confidence_level: string | null
          created_at: string
          id: string
          item_type: string
          mass_per_unit: number | null
          name: string
          notes: string | null
          organization_id: string
          price: number | null
          price_source: string
          procurement_request_id: string | null
          procurement_status: string
          quantity: number | null
          row_number: number
          source_file_id: string | null
          standard: string | null
          statement_id: string
          supplier: string | null
          total_price: number | null
          type_mark: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          confidence_level?: string | null
          created_at?: string
          id?: string
          item_type?: string
          mass_per_unit?: number | null
          name?: string
          notes?: string | null
          organization_id: string
          price?: number | null
          price_source?: string
          procurement_request_id?: string | null
          procurement_status?: string
          quantity?: number | null
          row_number?: number
          source_file_id?: string | null
          standard?: string | null
          statement_id: string
          supplier?: string | null
          total_price?: number | null
          type_mark?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          confidence?: number | null
          confidence_level?: string | null
          created_at?: string
          id?: string
          item_type?: string
          mass_per_unit?: number | null
          name?: string
          notes?: string | null
          organization_id?: string
          price?: number | null
          price_source?: string
          procurement_request_id?: string | null
          procurement_status?: string
          quantity?: number | null
          row_number?: number
          source_file_id?: string | null
          standard?: string | null
          statement_id?: string
          supplier?: string | null
          total_price?: number | null
          type_mark?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_statement_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statement_items_procurement_request_id_fkey"
            columns: ["procurement_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statement_items_source_file_id_fkey"
            columns: ["source_file_id"]
            isOneToOne: false
            referencedRelation: "material_statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statement_items_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "material_statements"
            referencedColumns: ["id"]
          },
        ]
      }
      material_statements: {
        Row: {
          classification_status: string | null
          created_at: string
          created_by: string | null
          detected_doc_type: string | null
          detected_source_type: string | null
          display_name: string | null
          file_name: string
          file_type: string
          file_url: string
          folder_id: string | null
          id: string
          is_recognized: boolean
          object_id: string | null
          organization_id: string
          section_id: string | null
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          classification_status?: string | null
          created_at?: string
          created_by?: string | null
          detected_doc_type?: string | null
          detected_source_type?: string | null
          display_name?: string | null
          file_name: string
          file_type?: string
          file_url: string
          folder_id?: string | null
          id?: string
          is_recognized?: boolean
          object_id?: string | null
          organization_id: string
          section_id?: string | null
          updated_at?: string
          year?: number
        }
        Update: {
          classification_status?: string | null
          created_at?: string
          created_by?: string | null
          detected_doc_type?: string | null
          detected_source_type?: string | null
          display_name?: string | null
          file_name?: string
          file_type?: string
          file_url?: string
          folder_id?: string | null
          id?: string
          is_recognized?: boolean
          object_id?: string | null
          organization_id?: string
          section_id?: string | null
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "material_statements_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "material_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statements_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "material_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_statements_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "material_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      max_groups: {
        Row: {
          chat_type: string | null
          created_at: string
          group_id: string
          group_name: string
          id: string
          is_active: boolean
          is_discovered: boolean
          last_api_at: string | null
          last_api_status: number | null
          last_max_message_id: string | null
          last_message_at: string | null
          notification_type: string
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chat_type?: string | null
          created_at?: string
          group_id: string
          group_name: string
          id?: string
          is_active?: boolean
          is_discovered?: boolean
          last_api_at?: string | null
          last_api_status?: number | null
          last_max_message_id?: string | null
          last_message_at?: string | null
          notification_type?: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          chat_type?: string | null
          created_at?: string
          group_id?: string
          group_name?: string
          id?: string
          is_active?: boolean
          is_discovered?: boolean
          last_api_at?: string | null
          last_api_status?: number | null
          last_max_message_id?: string | null
          last_message_at?: string | null
          notification_type?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "max_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      max_updates: {
        Row: {
          chat_id: string | null
          created_at: string
          payload: NonNullable<Json>
          update_id: number
        }
        ComputedFields: never
        Insert: {
          chat_id?: string | null
          created_at?: string
          payload: NonNullable<Json>
          update_id: number
        }
        Update: {
          chat_id?: string | null
          created_at?: string
          payload?: NonNullable<Json>
          update_id?: number
        }
        Relationships: []
      }
      max_webhook_logs: {
        Row: {
          chat_id: string | null
          created_at: string
          event_type: string | null
          group_id: string | null
          group_name: string | null
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chat_id?: string | null
          created_at?: string
          event_type?: string | null
          group_id?: string | null
          group_name?: string | null
          id?: string
          payload: NonNullable<Json>
        }
        Update: {
          chat_id?: string | null
          created_at?: string
          event_type?: string | null
          group_id?: string | null
          group_name?: string | null
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      message_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number
          file_type: string
          file_url: string
          id: string
          message_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_size: number
          file_type: string
          file_url: string
          id?: string
          message_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number
          file_type?: string
          file_url?: string
          id?: string
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          is_read: boolean
          sender_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          is_read?: boolean
          sender_id: string
          updated_at?: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          is_read?: boolean
          sender_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_dedup: {
        Row: {
          created_at: string
          dedup_key: string
          expires_at: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedup_key: string
          expires_at: string
          organization_id: string
        }
        Update: {
          created_at?: string
          dedup_key?: string
          expires_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_dedup_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_health: {
        Row: {
          component: string
          id: string
          last_check_at: string
          last_error: string | null
          latency_ms: number | null
          organization_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          component: string
          id?: string
          last_check_at?: string
          last_error?: string | null
          latency_ms?: number | null
          organization_id?: string | null
          status: string
        }
        Update: {
          component?: string
          id?: string
          last_check_at?: string
          last_error?: string | null
          latency_ms?: number | null
          organization_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_health_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_queue: {
        Row: {
          created_at: string
          dedup_key: string | null
          delivered_at: string | null
          entity_id: string | null
          entity_type: string | null
          event_type: string
          group_id: string
          group_name: string | null
          id: string
          last_error: string | null
          last_http_code: number | null
          last_response: string | null
          next_attempt_at: string
          organization_id: string
          payload: NonNullable<Json>
          platform: string
          provider_chat_id: string | null
          provider_message_id: string | null
          retry_count: number
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedup_key?: string | null
          delivered_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_type: string
          group_id: string
          group_name?: string | null
          id?: string
          last_error?: string | null
          last_http_code?: number | null
          last_response?: string | null
          next_attempt_at?: string
          organization_id: string
          payload?: NonNullable<Json>
          platform: string
          provider_chat_id?: string | null
          provider_message_id?: string | null
          retry_count?: number
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dedup_key?: string | null
          delivered_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_type?: string
          group_id?: string
          group_name?: string | null
          id?: string
          last_error?: string | null
          last_http_code?: number | null
          last_response?: string | null
          next_attempt_at?: string
          organization_id?: string
          payload?: NonNullable<Json>
          platform?: string
          provider_chat_id?: string | null
          provider_message_id?: string | null
          retry_count?: number
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_routing_rules: {
        Row: {
          created_at: string
          description: string | null
          event_type: string
          id: string
          is_enabled: boolean
          notification_type: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          event_type: string
          id?: string
          is_enabled?: boolean
          notification_type: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          event_type?: string
          id?: string
          is_enabled?: boolean
          notification_type?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_routing_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_schedule_settings: {
        Row: {
          created_at: string
          enabled: boolean
          notify_arrival_1d: boolean
          notify_arrival_3d: boolean
          notify_arrival_today: boolean
          notify_overdue: boolean
          notify_shipment_tomorrow: boolean
          organization_id: string
          send_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          notify_arrival_1d?: boolean
          notify_arrival_3d?: boolean
          notify_arrival_today?: boolean
          notify_overdue?: boolean
          notify_shipment_tomorrow?: boolean
          organization_id: string
          send_time?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          notify_arrival_1d?: boolean
          notify_arrival_3d?: boolean
          notify_arrival_today?: boolean
          notify_overdue?: boolean
          notify_shipment_tomorrow?: boolean
          organization_id?: string
          send_time?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          dedup_window_seconds: number
          max_per_minute: number
          mode: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          dedup_window_seconds?: number
          max_per_minute?: number
          mode?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          dedup_window_seconds?: number
          max_per_minute?: number
          mode?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string
          organization_id: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message: string
          organization_id: string
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string
          organization_id?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      object_documents: {
        Row: {
          created_at: string
          created_by: string | null
          doc_type: string
          file_url: string
          id: string
          name: string
          object_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          doc_type?: string
          file_url: string
          id?: string
          name: string
          object_id: string
          organization_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          doc_type?: string
          file_url?: string
          id?: string
          name?: string
          object_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "object_documents_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "object_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_import_sheets: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          spreadsheet_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          spreadsheet_id: string
          title?: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          spreadsheet_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_import_sheets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_letter_settings: {
        Row: {
          destination: string
          organization_id: string
          template_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          destination?: string
          organization_id: string
          template_path?: string | null
          updated_at?: string
        }
        Update: {
          destination?: string
          organization_id?: string
          template_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_letter_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          created_at: string | null
          description: string | null
          id: string
          inn: string | null
          logo_url: string | null
          name: string
          primary_color: string | null
          secondary_color: string | null
          telegram_auto_send_on_create: boolean | null
          telegram_auto_send_on_status_change: boolean | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          inn?: string | null
          logo_url?: string | null
          name: string
          primary_color?: string | null
          secondary_color?: string | null
          telegram_auto_send_on_create?: boolean | null
          telegram_auto_send_on_status_change?: boolean | null
          updated_at?: string | null
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          inn?: string | null
          logo_url?: string | null
          name?: string
          primary_color?: string | null
          secondary_color?: string | null
          telegram_auto_send_on_create?: boolean | null
          telegram_auto_send_on_status_change?: boolean | null
          updated_at?: string | null
        }
        Relationships: []
      }
      planner_stages: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          name: string
          object_id: string | null
          organization_id: string
          position: number
          start_date: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          name: string
          object_id?: string | null
          organization_id: string
          position?: number
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          name?: string
          object_id?: string | null
          organization_id?: string
          position?: number
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_stages_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_task_activity: {
        Row: {
          action: string
          created_at: string
          description: string | null
          field_name: string | null
          id: string
          new_value: string | null
          old_value: string | null
          organization_id: string
          reason: string | null
          task_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          description?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id: string
          reason?: string | null
          task_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          description?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
          reason?: string | null
          task_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "planner_task_activity_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_task_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          organization_id: string
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          organization_id: string
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          organization_id?: string
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_task_dependencies: {
        Row: {
          blocked_by_task_id: string
          created_at: string
          dep_type: string
          id: string
          organization_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_by_task_id: string
          created_at?: string
          dep_type?: string
          id?: string
          organization_id: string
          task_id: string
        }
        Update: {
          blocked_by_task_id?: string
          created_at?: string
          dep_type?: string
          id?: string
          organization_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_task_dependencies_blocked_by_task_id_fkey"
            columns: ["blocked_by_task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_task_dependencies_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_task_reminders: {
        Row: {
          channel: string
          created_at: string
          fire_at: string | null
          id: string
          offset_minutes: number
          organization_id: string
          sent_at: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          fire_at?: string | null
          id?: string
          offset_minutes: number
          organization_id: string
          sent_at?: string | null
          task_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          fire_at?: string | null
          id?: string
          offset_minutes?: number
          organization_id?: string
          sent_at?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_task_reminders_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_task_templates: {
        Row: {
          checklist: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          estimated_hours: number | null
          id: string
          name: string
          organization_id: string
          priority: string | null
          tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checklist?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimated_hours?: number | null
          id?: string
          name: string
          organization_id: string
          priority?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          checklist?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimated_hours?: number | null
          id?: string
          name?: string
          organization_id?: string
          priority?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      planner_tasks: {
        Row: {
          accepted_at: string | null
          actual_hours: number | null
          archived: boolean
          archived_at: string | null
          assignee_id: string | null
          assignee_name: string | null
          attachments: NonNullable<Json>
          blocked_reason: string | null
          blocked_until: string | null
          change_reason: string | null
          checklist: NonNullable<Json>
          co_assignee_ids: string[]
          completed_at: string | null
          created_at: string
          created_by: string | null
          delegated_to: string | null
          department_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          equipment_id: string | null
          equipment_ids: string[]
          estimated_hours: number | null
          hidden_auto: boolean
          id: string
          is_private: boolean
          last_auto_sync_at: string | null
          object_id: string | null
          organization_id: string
          parent_task_id: string | null
          position: number
          priority: string
          recurrence: Json | null
          request_id: string | null
          requires_acceptance: boolean
          reviewer_id: string | null
          source: string
          source_rule: string | null
          stage_id: string | null
          start_date: string | null
          status: string
          tags: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          actual_hours?: number | null
          archived?: boolean
          archived_at?: string | null
          assignee_id?: string | null
          assignee_name?: string | null
          attachments?: NonNullable<Json>
          blocked_reason?: string | null
          blocked_until?: string | null
          change_reason?: string | null
          checklist?: NonNullable<Json>
          co_assignee_ids?: string[]
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          delegated_to?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          equipment_id?: string | null
          equipment_ids?: string[]
          estimated_hours?: number | null
          hidden_auto?: boolean
          id?: string
          is_private?: boolean
          last_auto_sync_at?: string | null
          object_id?: string | null
          organization_id: string
          parent_task_id?: string | null
          position?: number
          priority?: string
          recurrence?: Json | null
          request_id?: string | null
          requires_acceptance?: boolean
          reviewer_id?: string | null
          source?: string
          source_rule?: string | null
          stage_id?: string | null
          start_date?: string | null
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          actual_hours?: number | null
          archived?: boolean
          archived_at?: string | null
          assignee_id?: string | null
          assignee_name?: string | null
          attachments?: NonNullable<Json>
          blocked_reason?: string | null
          blocked_until?: string | null
          change_reason?: string | null
          checklist?: NonNullable<Json>
          co_assignee_ids?: string[]
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          delegated_to?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          equipment_id?: string | null
          equipment_ids?: string[]
          estimated_hours?: number | null
          hidden_auto?: boolean
          id?: string
          is_private?: boolean
          last_auto_sync_at?: string | null
          object_id?: string | null
          organization_id?: string
          parent_task_id?: string | null
          position?: number
          priority?: string
          recurrence?: Json | null
          request_id?: string | null
          requires_acceptance?: boolean
          reviewer_id?: string | null
          source?: string
          source_rule?: string | null
          stage_id?: string | null
          start_date?: string | null
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_tasks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_tasks_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "planner_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_tasks_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "planner_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_items: {
        Row: {
          created_at: string
          id: string
          name: string
          price: number
          procurement_id: string
          qty: number
          request_id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          price?: number
          procurement_id: string
          qty?: number
          request_id: string
          total?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          price?: number
          procurement_id?: string
          qty?: number
          request_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "procurement_items_procurement_id_fkey"
            columns: ["procurement_id"]
            isOneToOne: false
            referencedRelation: "procurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "procurement_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_mail_messages: {
        Row: {
          body: string
          card_path: string
          created_at: string
          created_by: string
          gmail_message_id: string | null
          gmail_thread_id: string | null
          id: string
          kind: string
          operation_key: string
          organization_id: string
          recipient: string
          reply_check_attempted_at: string | null
          reply_check_error: boolean
          reply_checked_at: string | null
          reply_count: number | null
          request_ids: string[]
          response_linked_at: string | null
          sent_at: string | null
          state: string
          subject: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          card_path: string
          created_at?: string
          created_by: string
          gmail_message_id?: string | null
          gmail_thread_id?: string | null
          id?: string
          kind: string
          operation_key: string
          organization_id: string
          recipient: string
          reply_check_attempted_at?: string | null
          reply_check_error?: boolean
          reply_checked_at?: string | null
          reply_count?: number | null
          request_ids: string[]
          response_linked_at?: string | null
          sent_at?: string | null
          state: string
          subject: string
          supplier_id: string
        }
        Update: {
          body?: string
          card_path?: string
          created_at?: string
          created_by?: string
          gmail_message_id?: string | null
          gmail_thread_id?: string | null
          id?: string
          kind?: string
          operation_key?: string
          organization_id?: string
          recipient?: string
          reply_check_attempted_at?: string | null
          reply_check_error?: boolean
          reply_checked_at?: string | null
          reply_count?: number | null
          request_ids?: string[]
          response_linked_at?: string | null
          sent_at?: string | null
          state?: string
          subject?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "procurement_mail_messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "procurement_mail_messages_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_mail_settings: {
        Row: {
          card_path: string | null
          organization_id: string
          signature: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          card_path?: string | null
          organization_id: string
          signature?: string
          updated_at?: string
        }
        Update: {
          card_path?: string | null
          organization_id?: string
          signature?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "procurement_mail_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_mail_user_signatures: {
        Row: {
          organization_id: string
          signature: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          organization_id: string
          signature: string
          user_id?: string
        }
        Update: {
          organization_id?: string
          signature?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "procurement_mail_user_signatures_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_material_needs: {
        Row: {
          created_at: string
          created_by: string
          id: string
          lead_days: number
          needed_by: string
          object_id: string
          organization_id: string
          product_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          lead_days?: number
          needed_by: string
          object_id: string
          organization_id: string
          product_id: string
          quantity: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          lead_days?: number
          needed_by?: string
          object_id?: string
          organization_id?: string
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "procurement_material_needs_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "procurement_material_needs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "procurement_material_needs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "warehouse_products"
            referencedColumns: ["id"]
          },
        ]
      }
      procurements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string | null
          organization_id: string
          status: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          organization_id: string
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
          organization_id?: string
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "procurements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          organization_name: string
          phone: string | null
          position: string | null
          telegram_user_id: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          organization_name: string
          phone?: string | null
          position?: string | null
          telegram_user_id?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          organization_name?: string
          phone?: string | null
          position?: string | null
          telegram_user_id?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      report_inclusions: {
        Row: {
          created_at: string
          decision: string
          id: string
          note: string | null
          organization_id: string
          period: string
          request_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision?: string
          id?: string
          note?: string | null
          organization_id: string
          period: string
          request_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          decision?: string
          id?: string
          note?: string | null
          organization_id?: string
          period?: string
          request_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_inclusions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_activities: {
        Row: {
          action: string
          created_at: string | null
          description: string | null
          field_name: string | null
          id: string
          new_value: string | null
          old_value: string | null
          organization_id: string
          request_id: string
          snapshot: Json | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          description?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id: string
          request_id: string
          snapshot?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          description?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
          request_id?: string
          snapshot?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_activities_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          request_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          request_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          request_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_comments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_favorites: {
        Row: {
          created_at: string
          id: string
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          request_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          request_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_favorites_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_invoice_extracts: {
        Row: {
          created_at: string
          created_by: string
          extracted: NonNullable<Json>
          extraction_provider: string | null
          extraction_version: string | null
          file_path: string
          id: string
          request_id: string
          source_hash: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          extracted: NonNullable<Json>
          extraction_provider?: string | null
          extraction_version?: string | null
          file_path: string
          id?: string
          request_id: string
          source_hash?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          extracted?: NonNullable<Json>
          extraction_provider?: string | null
          extraction_version?: string | null
          file_path?: string
          id?: string
          request_id?: string
          source_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_invoice_extracts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_items: {
        Row: {
          article: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
          price: number
          quantity: number
          request_id: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          article?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id: string
          price?: number
          quantity?: number
          request_id: string
          unit?: string | null
        }
        Update: {
          article?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          price?: number
          quantity?: number
          request_id?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_notification_log: {
        Row: {
          forced: boolean
          id: string
          notification_type: string
          organization_id: string
          request_id: string
          sent_at: string
          sent_by: string | null
          telegram_message_id: number | null
        }
        ComputedFields: never
        Insert: {
          forced?: boolean
          id?: string
          notification_type: string
          organization_id: string
          request_id: string
          sent_at?: string
          sent_by?: string | null
          telegram_message_id?: number | null
        }
        Update: {
          forced?: boolean
          id?: string
          notification_type?: string
          organization_id?: string
          request_id?: string
          sent_at?: string
          sent_by?: string | null
          telegram_message_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "request_notification_log_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_objects: {
        Row: {
          address: string | null
          archived: boolean
          comment: string | null
          contract_number: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          project_end_date: string | null
          project_start_date: string | null
          responsible_user_id: string | null
          status: string
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived?: boolean
          comment?: string | null
          contract_number?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          project_end_date?: string | null
          project_start_date?: string | null
          responsible_user_id?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          address?: string | null
          archived?: boolean
          comment?: string | null
          contract_number?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          project_end_date?: string | null
          project_start_date?: string | null
          responsible_user_id?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_objects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_objects_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      request_participants: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          participant_type: string
          telegram_username: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          participant_type: string
          telegram_username?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          participant_type?: string
          telegram_username?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_participants_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      request_priorities: {
        Row: {
          color: string | null
          created_at: string | null
          id: string
          is_default: boolean | null
          name: string
          order: number
          organization_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          order?: number
          organization_id: string
          updated_at?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          order?: number
          organization_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_priorities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      request_reminders: {
        Row: {
          created_at: string
          id: string
          is_sent: boolean
          message: string | null
          remind_at: string
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_sent?: boolean
          message?: string | null
          remind_at: string
          request_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_sent?: boolean
          message?: string | null
          remind_at?: string
          request_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_reminders_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_shipments: {
        Row: {
          actual_arrival_date: string | null
          comment: string | null
          created_at: string
          created_by: string | null
          destination_city: string | null
          document_urls: NonNullable<Json>
          driver_name: string | null
          driver_phone: string | null
          id: string
          load_date: string | null
          organization_id: string
          origin_city: string | null
          planned_arrival_date: string | null
          request_id: string
          sequence_number: number
          shipment_mode: string | null
          status: string
          trailer_number: string | null
          transport_company: string | null
          transport_type: string
          updated_at: string
          vehicle_number: string | null
          waybill_number: string | null
        }
        ComputedFields: never
        Insert: {
          actual_arrival_date?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          destination_city?: string | null
          document_urls?: NonNullable<Json>
          driver_name?: string | null
          driver_phone?: string | null
          id?: string
          load_date?: string | null
          organization_id: string
          origin_city?: string | null
          planned_arrival_date?: string | null
          request_id: string
          sequence_number?: number
          shipment_mode?: string | null
          status?: string
          trailer_number?: string | null
          transport_company?: string | null
          transport_type?: string
          updated_at?: string
          vehicle_number?: string | null
          waybill_number?: string | null
        }
        Update: {
          actual_arrival_date?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          destination_city?: string | null
          document_urls?: NonNullable<Json>
          driver_name?: string | null
          driver_phone?: string | null
          id?: string
          load_date?: string | null
          organization_id?: string
          origin_city?: string | null
          planned_arrival_date?: string | null
          request_id?: string
          sequence_number?: number
          shipment_mode?: string | null
          status?: string
          trailer_number?: string | null
          transport_company?: string | null
          transport_type?: string
          updated_at?: string
          vehicle_number?: string | null
          waybill_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_shipments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_statuses: {
        Row: {
          color: string | null
          created_at: string | null
          id: string
          is_default: boolean | null
          name: string
          order: number
          organization_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          order?: number
          organization_id: string
          updated_at?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          order?: number
          organization_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_statuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      request_supply_links: {
        Row: {
          balance_id: string | null
          created_at: string
          created_by: string
          evidence: string
          id: string
          item_id: string
          order_line: string | null
          organization_id: string
          qty: number
          released_at: string | null
          released_by: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          balance_id?: string | null
          created_at?: string
          created_by: string
          evidence: string
          id?: string
          item_id: string
          order_line?: string | null
          organization_id: string
          qty: number
          released_at?: string | null
          released_by?: string | null
          request_id: string
        }
        Update: {
          balance_id?: string | null
          created_at?: string
          created_by?: string
          evidence?: string
          id?: string
          item_id?: string
          order_line?: string | null
          organization_id?: string
          qty?: number
          released_at?: string | null
          released_by?: string | null
          request_id?: string
        }
        Relationships: []
      }
      requests: {
        Row: {
          actual_arrival_date: string | null
          amount: number | null
          amount_2: number | null
          amount_3: number | null
          applicant: string | null
          applicant_justification: string | null
          applicant_user_id: string | null
          archived: boolean
          availability_delivery_time: string | null
          awaiting_comment_from: string | null
          client_id: string | null
          comments: string | null
          commercial_offers: NonNullable<Json>
          contractor: string | null
          created_at: string | null
          created_by: string | null
          delivery_date: string | null
          description: string
          document_url: string | null
          document_urls: string[] | null
          equipment_id: string | null
          estimated_delivery_days: number | null
          executor: string | null
          id: string
          invoice_date: string | null
          invoice_number: string | null
          invoice_number_2: string | null
          invoice_number_3: string | null
          invoice_routed_at: string | null
          invoice_routed_by: string | null
          invoice_routing: string | null
          is_project: boolean
          object_id: string | null
          operation_type: string | null
          order_days: number | null
          organization_id: string | null
          parent_request_id: string | null
          payment_date: string | null
          payment_percent: number | null
          payment_percentage: number | null
          payment_status: string | null
          photo_url: string | null
          photo_urls: string[] | null
          planned_delivery_date: string | null
          priority: string | null
          product_id: string | null
          quantity: number | null
          received_by: string | null
          request_date: string
          request_number: string
          request_type: string | null
          reserve_on_warehouse: boolean | null
          shipment_date: string | null
          status: string
          telegram_message_id: number | null
          telegram_message_ids: number[] | null
          telegram_procurement_message_id: number | null
          transport_company: string | null
          unit: string | null
          updated_at: string | null
          warehouse_id: string | null
          waybill_number: string | null
          build_assigned_message: string | null
          build_assigned_message_v2: string | null
          build_incoming_message: string | null
          build_incoming_message_v2: string | null
          build_request_message: string | null
        }
        ComputedFields:
          | "build_assigned_message"
          | "build_assigned_message_v2"
          | "build_incoming_message"
          | "build_incoming_message_v2"
          | "build_request_message"
        Insert: {
          actual_arrival_date?: string | null
          amount?: number | null
          amount_2?: number | null
          amount_3?: number | null
          applicant?: string | null
          applicant_justification?: string | null
          applicant_user_id?: string | null
          archived?: boolean
          availability_delivery_time?: string | null
          awaiting_comment_from?: string | null
          client_id?: string | null
          comments?: string | null
          commercial_offers?: NonNullable<Json>
          contractor?: string | null
          created_at?: string | null
          created_by?: string | null
          delivery_date?: string | null
          description: string
          document_url?: string | null
          document_urls?: string[] | null
          equipment_id?: string | null
          estimated_delivery_days?: number | null
          executor?: string | null
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_number_2?: string | null
          invoice_number_3?: string | null
          invoice_routed_at?: string | null
          invoice_routed_by?: string | null
          invoice_routing?: string | null
          is_project?: boolean
          object_id?: string | null
          operation_type?: string | null
          order_days?: number | null
          organization_id?: string | null
          parent_request_id?: string | null
          payment_date?: string | null
          payment_percent?: number | null
          payment_percentage?: number | null
          payment_status?: string | null
          photo_url?: string | null
          photo_urls?: string[] | null
          planned_delivery_date?: string | null
          priority?: string | null
          product_id?: string | null
          quantity?: number | null
          received_by?: string | null
          request_date: string
          request_number: string
          request_type?: string | null
          reserve_on_warehouse?: boolean | null
          shipment_date?: string | null
          status?: string
          telegram_message_id?: number | null
          telegram_message_ids?: number[] | null
          telegram_procurement_message_id?: number | null
          transport_company?: string | null
          unit?: string | null
          updated_at?: string | null
          warehouse_id?: string | null
          waybill_number?: string | null
        }
        Update: {
          actual_arrival_date?: string | null
          amount?: number | null
          amount_2?: number | null
          amount_3?: number | null
          applicant?: string | null
          applicant_justification?: string | null
          applicant_user_id?: string | null
          archived?: boolean
          availability_delivery_time?: string | null
          awaiting_comment_from?: string | null
          client_id?: string | null
          comments?: string | null
          commercial_offers?: NonNullable<Json>
          contractor?: string | null
          created_at?: string | null
          created_by?: string | null
          delivery_date?: string | null
          description?: string
          document_url?: string | null
          document_urls?: string[] | null
          equipment_id?: string | null
          estimated_delivery_days?: number | null
          executor?: string | null
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_number_2?: string | null
          invoice_number_3?: string | null
          invoice_routed_at?: string | null
          invoice_routed_by?: string | null
          invoice_routing?: string | null
          is_project?: boolean
          object_id?: string | null
          operation_type?: string | null
          order_days?: number | null
          organization_id?: string | null
          parent_request_id?: string | null
          payment_date?: string | null
          payment_percent?: number | null
          payment_percentage?: number | null
          payment_status?: string | null
          photo_url?: string | null
          photo_urls?: string[] | null
          planned_delivery_date?: string | null
          priority?: string | null
          product_id?: string | null
          quantity?: number | null
          received_by?: string | null
          request_date?: string
          request_number?: string
          request_type?: string | null
          reserve_on_warehouse?: boolean | null
          shipment_date?: string | null
          status?: string
          telegram_message_id?: number | null
          telegram_message_ids?: number[] | null
          telegram_procurement_message_id?: number | null
          transport_company?: string | null
          unit?: string | null
          updated_at?: string | null
          warehouse_id?: string | null
          waybill_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_parent_request_id_fkey"
            columns: ["parent_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "warehouse_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_request_filters: {
        Row: {
          created_at: string
          filters: NonNullable<Json>
          id: string
          is_default: boolean | null
          name: string
          organization_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          is_default?: boolean | null
          name: string
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          is_default?: boolean | null
          name?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_request_filters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_items: {
        Row: {
          created_at: string
          id: string
          material_name: string
          organization_id: string
          product_id: string | null
          quantity: number | null
          shipment_id: string
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          material_name: string
          organization_id: string
          product_id?: string | null
          quantity?: number | null
          shipment_id: string
          unit?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          material_name?: string
          organization_id?: string
          product_id?: string | null
          quantity?: number | null
          shipment_id?: string
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_items_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "request_shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      spare_part_deadstock: {
        Row: {
          article: string | null
          buyer: string | null
          comment: string | null
          created_at: string
          created_by: string | null
          cross_numbers: string[]
          id: string
          is_archived: boolean
          manufacturer: string | null
          market_price: number | null
          min_sale_price: number | null
          name: string
          organization_id: string
          photos: string[]
          quantity: number
          reason: string | null
          sale_price: number | null
          sold_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article?: string | null
          buyer?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          id?: string
          is_archived?: boolean
          manufacturer?: string | null
          market_price?: number | null
          min_sale_price?: number | null
          name: string
          organization_id: string
          photos?: string[]
          quantity?: number
          reason?: string | null
          sale_price?: number | null
          sold_at?: string | null
          updated_at?: string
        }
        Update: {
          article?: string | null
          buyer?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          id?: string
          is_archived?: boolean
          manufacturer?: string | null
          market_price?: number | null
          min_sale_price?: number | null
          name?: string
          organization_id?: string
          photos?: string[]
          quantity?: number
          reason?: string | null
          sale_price?: number | null
          sold_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "spare_part_deadstock_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_deadstock_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      spare_part_equipment: {
        Row: {
          created_at: string
          equipment_id: string
          id: string
          organization_id: string
          spare_part_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          equipment_id: string
          id?: string
          organization_id: string
          spare_part_id: string
        }
        Update: {
          created_at?: string
          equipment_id?: string
          id?: string
          organization_id?: string
          spare_part_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spare_part_equipment_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_equipment_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_equipment_spare_part_id_fkey"
            columns: ["spare_part_id"]
            isOneToOne: false
            referencedRelation: "spare_parts"
            referencedColumns: ["id"]
          },
        ]
      }
      spare_part_movements: {
        Row: {
          buyer: string | null
          comment: string | null
          created_at: string
          created_by: string | null
          equipment_id: string | null
          id: string
          object_id: string | null
          organization_id: string
          quantity: number
          reason: string | null
          responsible_user_id: string | null
          spare_part_id: string
          type: string
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          buyer?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id?: string | null
          id?: string
          object_id?: string | null
          organization_id: string
          quantity: number
          reason?: string | null
          responsible_user_id?: string | null
          spare_part_id: string
          type: string
          unit_price?: number | null
        }
        Update: {
          buyer?: string | null
          comment?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id?: string | null
          id?: string
          object_id?: string | null
          organization_id?: string
          quantity?: number
          reason?: string | null
          responsible_user_id?: string | null
          spare_part_id?: string
          type?: string
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "spare_part_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_movements_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_movements_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_movements_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spare_part_movements_spare_part_id_fkey"
            columns: ["spare_part_id"]
            isOneToOne: false
            referencedRelation: "spare_parts"
            referencedColumns: ["id"]
          },
        ]
      }
      spare_parts: {
        Row: {
          article: string
          avg_cost: number | null
          category: string | null
          cell: string | null
          created_at: string
          created_by: string | null
          cross_numbers: string[]
          equipment_model: string | null
          equipment_number: string | null
          equipment_type: string | null
          id: string
          is_archived: boolean
          last_receipt_at: string | null
          manufacturer: string | null
          min_stock: number
          name: string
          notes: string | null
          organization_id: string
          photos: string[]
          price: number | null
          purchase_price: number | null
          quantity: number | null
          rack: string | null
          shelf: string | null
          storage_location: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article: string
          avg_cost?: number | null
          category?: string | null
          cell?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          equipment_model?: string | null
          equipment_number?: string | null
          equipment_type?: string | null
          id?: string
          is_archived?: boolean
          last_receipt_at?: string | null
          manufacturer?: string | null
          min_stock?: number
          name: string
          notes?: string | null
          organization_id: string
          photos?: string[]
          price?: number | null
          purchase_price?: number | null
          quantity?: number | null
          rack?: string | null
          shelf?: string | null
          storage_location?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          article?: string
          avg_cost?: number | null
          category?: string | null
          cell?: string | null
          created_at?: string
          created_by?: string | null
          cross_numbers?: string[]
          equipment_model?: string | null
          equipment_number?: string | null
          equipment_type?: string | null
          id?: string
          is_archived?: boolean
          last_receipt_at?: string | null
          manufacturer?: string | null
          min_stock?: number
          name?: string
          notes?: string | null
          organization_id?: string
          photos?: string[]
          price?: number | null
          purchase_price?: number | null
          quantity?: number | null
          rack?: string | null
          shelf?: string | null
          storage_location?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "spare_parts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          comment: string | null
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          product_id: string
          quantity: number
          request_id: string | null
          type: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          product_id: string
          quantity: number
          request_id?: string | null
          type: string
          warehouse_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          product_id?: string
          quantity?: number
          request_id?: string | null
          type?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "warehouse_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          created_at: string | null
          description: string | null
          features: NonNullable<Json>
          id: string
          is_active: boolean | null
          max_requests_per_month: number | null
          max_users: number | null
          name: string
          price_monthly: number
          price_yearly: number | null
          slug: string
          stripe_price_id_monthly: string | null
          stripe_price_id_yearly: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean | null
          max_requests_per_month?: number | null
          max_users?: number | null
          name: string
          price_monthly: number
          price_yearly?: number | null
          slug: string
          stripe_price_id_monthly?: string | null
          stripe_price_id_yearly?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean | null
          max_requests_per_month?: number | null
          max_users?: number | null
          name?: string
          price_monthly?: number
          price_yearly?: number | null
          slug?: string
          stripe_price_id_monthly?: string | null
          stripe_price_id_yearly?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          canceled_at: string | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          id: string
          organization_id: string
          plan_id: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          canceled_at?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id: string
          plan_id: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string | null
        }
        Update: {
          canceled_at?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id?: string
          plan_id?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_list_items: {
        Row: {
          address: string | null
          contact_person: string | null
          created_at: string
          email: string | null
          extraction_failed: boolean
          id: string
          list_id: string
          note: string | null
          organization_id: string
          payment_terms: string | null
          phone: string | null
          position: number
          region: string
          supplier_name: string | null
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          extraction_failed?: boolean
          id?: string
          list_id: string
          note?: string | null
          organization_id: string
          payment_terms?: string | null
          phone?: string | null
          position?: number
          region?: string
          supplier_name?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          extraction_failed?: boolean
          id?: string
          list_id?: string
          note?: string | null
          organization_id?: string
          payment_terms?: string | null
          phone?: string | null
          position?: number
          region?: string
          supplier_name?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_list_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "supplier_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_lists: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          object_id: string | null
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          object_id?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          object_id?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          address: string | null
          bank_account: string | null
          bank_name: string | null
          bik: string | null
          category: string
          city: string | null
          contact_person: string | null
          created_at: string
          created_by: string | null
          director_name: string | null
          director_name_dative: string | null
          director_position: string | null
          email: string | null
          id: string
          inn: string | null
          kpp: string | null
          name: string
          nomenclature: string | null
          notes: string | null
          ogrn: string | null
          organization_id: string
          phone: string | null
          reliability: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          bank_account?: string | null
          bank_name?: string | null
          bik?: string | null
          category?: string
          city?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          director_name?: string | null
          director_name_dative?: string | null
          director_position?: string | null
          email?: string | null
          id?: string
          inn?: string | null
          kpp?: string | null
          name: string
          nomenclature?: string | null
          notes?: string | null
          ogrn?: string | null
          organization_id: string
          phone?: string | null
          reliability?: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          bank_account?: string | null
          bank_name?: string | null
          bik?: string | null
          category?: string
          city?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          director_name?: string | null
          director_name_dative?: string | null
          director_position?: string | null
          email?: string | null
          id?: string
          inn?: string | null
          kpp?: string | null
          name?: string
          nomenclature?: string | null
          notes?: string | null
          ogrn?: string | null
          organization_id?: string
          phone?: string | null
          reliability?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      task_notifications: {
        Row: {
          created_at: string
          id: string
          notified: boolean
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notified?: boolean
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notified?: boolean
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          completed_at: string | null
          completed_by: string | null
          completion_comment: string | null
          completion_status: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          organization_id: string
          priority: string
          status: string
          task_number: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completion_comment?: string | null
          completion_status?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          organization_id: string
          priority?: string
          status?: string
          task_number?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completion_comment?: string | null
          completion_status?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          organization_id?: string
          priority?: string
          status?: string
          task_number?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_groups: {
        Row: {
          chat_type: string | null
          created_at: string
          group_id: string
          group_name: string
          id: string
          is_active: boolean
          is_discovered: boolean
          last_api_at: string | null
          last_api_status: number | null
          last_message_at: string | null
          notification_type: string
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chat_type?: string | null
          created_at?: string
          group_id: string
          group_name: string
          id?: string
          is_active?: boolean
          is_discovered?: boolean
          last_api_at?: string | null
          last_api_status?: number | null
          last_message_at?: string | null
          notification_type?: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          chat_type?: string | null
          created_at?: string
          group_id?: string
          group_name?: string
          id?: string
          is_active?: boolean
          is_discovered?: boolean
          last_api_at?: string | null
          last_api_status?: number | null
          last_message_at?: string | null
          notification_type?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_settings: {
        Row: {
          auto_send_on_create: boolean | null
          auto_send_on_status_change: boolean | null
          auto_send_to_procurement: boolean | null
          bot_token: string | null
          chat_id: string | null
          created_at: string | null
          deadline_chat_id: string | null
          id: string
          invoice_chat_id: string | null
          organization_id: string
          procurement_chat_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          auto_send_on_create?: boolean | null
          auto_send_on_status_change?: boolean | null
          auto_send_to_procurement?: boolean | null
          bot_token?: string | null
          chat_id?: string | null
          created_at?: string | null
          deadline_chat_id?: string | null
          id?: string
          invoice_chat_id?: string | null
          organization_id: string
          procurement_chat_id?: string | null
          updated_at?: string | null
        }
        Update: {
          auto_send_on_create?: boolean | null
          auto_send_on_status_change?: boolean | null
          auto_send_to_procurement?: boolean | null
          bot_token?: string | null
          chat_id?: string | null
          created_at?: string | null
          deadline_chat_id?: string | null
          id?: string
          invoice_chat_id?: string | null
          organization_id?: string
          procurement_chat_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telegram_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_webhook_logs: {
        Row: {
          chat_id: string | null
          created_at: string
          event_type: string | null
          group_id: string | null
          group_name: string | null
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chat_id?: string | null
          created_at?: string
          event_type?: string | null
          group_id?: string | null
          group_name?: string | null
          id?: string
          payload: NonNullable<Json>
        }
        Update: {
          chat_id?: string | null
          created_at?: string
          event_type?: string | null
          group_id?: string | null
          group_name?: string | null
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      trust_letters: {
        Row: {
          carrier: string
          created_at: string
          created_by: string
          file_path: string
          id: string
          number: string
          organization_id: string
          payload: NonNullable<Json>
          request_ids: string[]
        }
        ComputedFields: never
        Insert: {
          carrier: string
          created_at?: string
          created_by: string
          file_path: string
          id?: string
          number: string
          organization_id: string
          payload: NonNullable<Json>
          request_ids: string[]
        }
        Update: {
          carrier?: string
          created_at?: string
          created_by?: string
          file_path?: string
          id?: string
          number?: string
          organization_id?: string
          payload?: NonNullable<Json>
          request_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "trust_letters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_organizations: {
        Row: {
          can_manage_tasks: boolean
          created_at: string | null
          deactivated_at: string | null
          deactivated_by: string | null
          department_id: string | null
          id: string
          is_active: boolean
          organization_id: string
          planner_access: boolean
          role: Database["public"]["Enums"]["organization_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_manage_tasks?: boolean
          created_at?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          department_id?: string | null
          id?: string
          is_active?: boolean
          organization_id: string
          planner_access?: boolean
          role?: Database["public"]["Enums"]["organization_role"]
          user_id: string
        }
        Update: {
          can_manage_tasks?: boolean
          created_at?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          department_id?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string
          planner_access?: boolean
          role?: Database["public"]["Enums"]["organization_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_organizations_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_organizations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_permissions: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          organization_id: string
          permission_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          organization_id: string
          permission_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          organization_id?: string
          permission_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permissions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_balances: {
        Row: {
          cell_id: string | null
          id: string
          organization_id: string
          quantity: number
          unit_id: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          cell_id?: string | null
          id?: string
          organization_id: string
          quantity?: number
          unit_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          cell_id?: string | null
          id?: string
          organization_id?: string
          quantity?: number
          unit_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_balances_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "warehouse_cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_balances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_balances_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_balances_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_cells: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          organization_id: string
          qr_token: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          organization_id: string
          qr_token?: string
          warehouse_id: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string
          qr_token?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_cells_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_cells_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_damaged_balances: {
        Row: {
          id: string
          organization_id: string
          quantity: number
          unit_id: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          organization_id: string
          quantity?: number
          unit_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          id?: string
          organization_id?: string
          quantity?: number
          unit_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_damaged_balances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_damaged_balances_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_damaged_balances_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_document_lines: {
        Row: {
          created_at: string
          document_id: string
          from_cell_id: string | null
          from_warehouse_id: string | null
          id: string
          issue_id: string | null
          organization_id: string
          quantity: number
          to_cell_id: string | null
          to_warehouse_id: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          from_cell_id?: string | null
          from_warehouse_id?: string | null
          id?: string
          issue_id?: string | null
          organization_id: string
          quantity: number
          to_cell_id?: string | null
          to_warehouse_id?: string | null
          unit_id: string
        }
        Update: {
          created_at?: string
          document_id?: string
          from_cell_id?: string | null
          from_warehouse_id?: string | null
          id?: string
          issue_id?: string | null
          organization_id?: string
          quantity?: number
          to_cell_id?: string | null
          to_warehouse_id?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_document_lines_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_from_cell_id_fkey"
            columns: ["from_cell_id"]
            isOneToOne: false
            referencedRelation: "warehouse_cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_from_warehouse_id_fkey"
            columns: ["from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "warehouse_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_to_cell_id_fkey"
            columns: ["to_cell_id"]
            isOneToOne: false
            referencedRelation: "warehouse_cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_document_lines_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_documents: {
        Row: {
          comment: string | null
          created_at: string
          created_by: string | null
          doc_type: string
          equipment_id: string | null
          id: string
          number: string | null
          object_id: string | null
          operation_date: string | null
          operation_key: string | null
          organization_id: string
          posted_at: string | null
          posted_by: string | null
          recipient_name: string | null
          recipient_user_id: string | null
          request_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          doc_type: string
          equipment_id?: string | null
          id?: string
          number?: string | null
          object_id?: string | null
          operation_date?: string | null
          operation_key?: string | null
          organization_id: string
          posted_at?: string | null
          posted_by?: string | null
          recipient_name?: string | null
          recipient_user_id?: string | null
          request_id?: string | null
          status?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string
          equipment_id?: string | null
          id?: string
          number?: string | null
          object_id?: string | null
          operation_date?: string | null
          operation_key?: string | null
          organization_id?: string
          posted_at?: string | null
          posted_by?: string | null
          recipient_name?: string | null
          recipient_user_id?: string | null
          request_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_documents_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_documents_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_documents_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_inventories: {
        Row: {
          created_at: string
          created_by: string
          document_id: string | null
          id: string
          organization_id: string
          posted_at: string | null
          posted_by: string | null
          snapshot_at: string
          snapshot_ledger_id: number
          status: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          document_id?: string | null
          id?: string
          organization_id: string
          posted_at?: string | null
          posted_by?: string | null
          snapshot_at?: string
          snapshot_ledger_id?: number
          status?: string
          warehouse_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          document_id?: string | null
          id?: string
          organization_id?: string
          posted_at?: string | null
          posted_by?: string | null
          snapshot_at?: string
          snapshot_ledger_id?: number
          status?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_inventories_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_inventories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_inventories_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_inventory_lines: {
        Row: {
          counted_at: string | null
          counted_by: string | null
          counted_qty: number | null
          expected_qty: number
          id: string
          inventory_id: string
          organization_id: string
          reason: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          counted_at?: string | null
          counted_by?: string | null
          counted_qty?: number | null
          expected_qty?: number
          id?: string
          inventory_id: string
          organization_id: string
          reason?: string | null
          unit_id: string
        }
        Update: {
          counted_at?: string | null
          counted_by?: string | null
          counted_qty?: number | null
          expected_qty?: number
          id?: string
          inventory_id?: string
          organization_id?: string
          reason?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_inventory_lines_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "warehouse_inventories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_inventory_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_inventory_lines_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_issue_returns: {
        Row: {
          condition: string
          created_at: string
          created_by: string
          document_id: string | null
          id: string
          issue_id: string
          note: string | null
          operation_key: string
          organization_id: string
          quantity: number
          reason: string | null
          reversal_of: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          condition: string
          created_at?: string
          created_by: string
          document_id?: string | null
          id?: string
          issue_id: string
          note?: string | null
          operation_key: string
          organization_id: string
          quantity: number
          reason?: string | null
          reversal_of?: string | null
          warehouse_id: string
        }
        Update: {
          condition?: string
          created_at?: string
          created_by?: string
          document_id?: string | null
          id?: string
          issue_id?: string
          note?: string | null
          operation_key?: string
          organization_id?: string
          quantity?: number
          reason?: string | null
          reversal_of?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_issue_returns_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_returns_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "warehouse_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_returns_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_returns_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: true
            referencedRelation: "warehouse_issue_returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_returns_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_issue_usages: {
        Row: {
          created_at: string
          created_by: string
          equipment_id: string | null
          id: string
          issue_id: string
          kind: string
          note: string | null
          operation_date: string
          operation_key: string
          organization_id: string
          quantity: number
          reason: string | null
          reversal_of: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          equipment_id?: string | null
          id?: string
          issue_id: string
          kind: string
          note?: string | null
          operation_date: string
          operation_key: string
          organization_id: string
          quantity: number
          reason?: string | null
          reversal_of?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          equipment_id?: string | null
          id?: string
          issue_id?: string
          kind?: string
          note?: string | null
          operation_date?: string
          operation_key?: string
          organization_id?: string
          quantity?: number
          reason?: string | null
          reversal_of?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_issue_usages_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_usages_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "warehouse_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_usages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issue_usages_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: true
            referencedRelation: "warehouse_issue_usages"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_issues: {
        Row: {
          cell_id: string | null
          consumed_qty: number
          created_at: string
          document_id: string
          equipment_id: string | null
          id: string
          installed_qty: number
          issued_qty: number
          note: string | null
          object_id: string | null
          operation_date: string | null
          organization_id: string
          received_confirmed_at: string | null
          received_confirmed_by: string | null
          received_confirmed_proxy: boolean
          recipient_name: string
          recipient_user_id: string | null
          request_id: string | null
          returned_qty: number
          unit_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          cell_id?: string | null
          consumed_qty?: number
          created_at?: string
          document_id: string
          equipment_id?: string | null
          id?: string
          installed_qty?: number
          issued_qty: number
          note?: string | null
          object_id?: string | null
          operation_date?: string | null
          organization_id: string
          received_confirmed_at?: string | null
          received_confirmed_by?: string | null
          received_confirmed_proxy?: boolean
          recipient_name: string
          recipient_user_id?: string | null
          request_id?: string | null
          returned_qty?: number
          unit_id: string
          warehouse_id: string
        }
        Update: {
          cell_id?: string | null
          consumed_qty?: number
          created_at?: string
          document_id?: string
          equipment_id?: string | null
          id?: string
          installed_qty?: number
          issued_qty?: number
          note?: string | null
          object_id?: string | null
          operation_date?: string | null
          organization_id?: string
          received_confirmed_at?: string | null
          received_confirmed_by?: string | null
          received_confirmed_proxy?: boolean
          recipient_name?: string
          recipient_user_id?: string | null
          request_id?: string | null
          returned_qty?: number
          unit_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_issues_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "warehouse_cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_issues_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_ledger: {
        Row: {
          balance_after: number
          cell_id: string | null
          created_at: string
          created_by: string | null
          delta: number
          document_id: string
          id: number
          line_id: string | null
          operation: string
          organization_id: string
          unit_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          cell_id?: string | null
          created_at?: string
          created_by?: string | null
          delta: number
          document_id: string
          id?: number
          line_id?: string | null
          operation: string
          organization_id: string
          unit_id: string
          warehouse_id: string
        }
        Update: {
          balance_after?: number
          cell_id?: string | null
          created_at?: string
          created_by?: string | null
          delta?: number
          document_id?: string
          id?: number
          line_id?: string | null
          operation?: string
          organization_id?: string
          unit_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_ledger_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "warehouse_cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_ledger_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_ledger_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "warehouse_document_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_ledger_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_ledger_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_ledger_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_products: {
        Row: {
          article: string | null
          category: string | null
          created_at: string
          equipment_id: string | null
          id: string
          min_stock: number | null
          name: string
          organization_id: string
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article?: string | null
          category?: string | null
          created_at?: string
          equipment_id?: string | null
          id?: string
          min_stock?: number | null
          name: string
          organization_id: string
          unit?: string | null
          updated_at?: string
        }
        Update: {
          article?: string | null
          category?: string | null
          created_at?: string
          equipment_id?: string | null
          id?: string
          min_stock?: number | null
          name?: string
          organization_id?: string
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_products_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_products_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_receipt_batch_lines: {
        Row: {
          accepted_qty: number
          batch_id: string
          created_at: string
          defect_qty: number
          expected_qty: number
          id: string
          note: string | null
          organization_id: string
          photo_paths: string[]
          request_item_id: string | null
          unit: string
          unit_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_qty?: number
          batch_id: string
          created_at?: string
          defect_qty?: number
          expected_qty: number
          id?: string
          note?: string | null
          organization_id: string
          photo_paths?: string[]
          request_item_id?: string | null
          unit: string
          unit_id?: string | null
        }
        Update: {
          accepted_qty?: number
          batch_id?: string
          created_at?: string
          defect_qty?: number
          expected_qty?: number
          id?: string
          note?: string | null
          organization_id?: string
          photo_paths?: string[]
          request_item_id?: string | null
          unit?: string
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_receipt_batch_lines_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_receipt_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batch_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batch_lines_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batch_lines_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "warehouse_units"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_receipt_batches: {
        Row: {
          created_at: string
          created_by: string
          discrepancy_confirmed: boolean
          document_id: string | null
          id: string
          operation_key: string
          organization_id: string
          physical_receiver_id: string | null
          physical_receiver_name: string | null
          received_by: string
          receiver_name: string
          request_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          discrepancy_confirmed?: boolean
          document_id?: string | null
          id?: string
          operation_key: string
          organization_id: string
          physical_receiver_id?: string | null
          physical_receiver_name?: string | null
          received_by: string
          receiver_name: string
          request_id: string
          warehouse_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          discrepancy_confirmed?: boolean
          document_id?: string | null
          id?: string
          operation_key?: string
          organization_id?: string
          physical_receiver_id?: string | null
          physical_receiver_name?: string | null
          received_by?: string
          receiver_name?: string
          request_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_receipt_batches_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: true
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batches_physical_receiver_id_fkey"
            columns: ["physical_receiver_id"]
            isOneToOne: false
            referencedRelation: "warehouse_receivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batches_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipt_batches_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_receiver_changes: {
        Row: {
          batch_id: string
          changed_at: string
          changed_by: string
          id: string
          new_name: string
          old_name: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          changed_at?: string
          changed_by: string
          id?: string
          new_name: string
          old_name?: string | null
          organization_id: string
        }
        Update: {
          batch_id?: string
          changed_at?: string
          changed_by?: string
          id?: string
          new_name?: string
          old_name?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_receiver_changes_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_receipt_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receiver_changes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_receivers: {
        Row: {
          created_at: string
          created_by: string
          full_name: string
          id: string
          name_key: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          full_name: string
          id?: string
          name_key?: never
          organization_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          full_name?: string
          id?: string
          name_key?: never
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_receivers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_request_receipts: {
        Row: {
          confirmed_lines: Json | null
          created_by: string
          document_id: string
          id: string
          organization_id: string
          received_at: string
          received_by: string
          receiver_name: string
          request_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_lines?: Json | null
          created_by?: string
          document_id: string
          id?: string
          organization_id: string
          received_at?: string
          received_by: string
          receiver_name: string
          request_id: string
          warehouse_id: string
        }
        Update: {
          confirmed_lines?: Json | null
          created_by?: string
          document_id?: string
          id?: string
          organization_id?: string
          received_at?: string
          received_by?: string
          receiver_name?: string
          request_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_request_receipts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: true
            referencedRelation: "warehouse_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_request_receipts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_request_receipts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_request_receipts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_units: {
        Row: {
          batch_number: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          organization_id: string
          product_id: string | null
          qr_token: string
          request_item_id: string | null
          request_number: string | null
          request_title: string | null
          serial_number: string | null
          source_request_id: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          batch_number?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          name: string
          organization_id: string
          product_id?: string | null
          qr_token?: string
          request_item_id?: string | null
          request_number?: string | null
          request_title?: string | null
          serial_number?: string | null
          source_request_id?: string | null
          unit?: string
        }
        Update: {
          batch_number?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          product_id?: string | null
          qr_token?: string
          request_item_id?: string | null
          request_number?: string | null
          request_title?: string | null
          serial_number?: string | null
          source_request_id?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_units_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "warehouse_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_units_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_units_source_request_id_fkey"
            columns: ["source_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          object_id: string | null
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          object_id?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          object_id?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_object_id_fkey"
            columns: ["object_id"]
            isOneToOne: false
            referencedRelation: "request_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _priority_emoji: { Args: { _p: string }; Returns: string }
      _status_emoji: { Args: { _s: string }; Returns: string }
      append_intelligence_instruction: {
        Args: {
          p_content: string
          p_domain: string
          p_org: string
          p_user: string
        }
        Returns: number
      }
      apply_agent_expense_transfer: {
        Args: { p_report: string; p_requests: string[] }
        Returns: number
      }
      build_assigned_message: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["requests"]["Row"],
            Database["public"]["Tables"]["requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      build_assigned_message_by_id: {
        Args: { _request_id: string }
        Returns: string
      }
      build_assigned_message_v2: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["requests"]["Row"],
            Database["public"]["Tables"]["requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      build_executive_max_digest: {
        Args: { p_day: string; p_org: string }
        Returns: string
      }
      build_incoming_message: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["requests"]["Row"],
            Database["public"]["Tables"]["requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      build_incoming_message_v2: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["requests"]["Row"],
            Database["public"]["Tables"]["requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      build_logistics_max_digest: {
        Args: { p_day: string; p_org: string }
        Returns: string
      }
      build_request_message: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["requests"]["Row"],
            Database["public"]["Tables"]["requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      build_request_message_by_id: {
        Args: { _request_id: string }
        Returns: string
      }
      can_approve_crss_invoices: { Args: { org_id: string }; Returns: boolean }
      can_use_trust_letters: {
        Args: { _org: string; _user: string }
        Returns: boolean
      }
      cancel_warehouse_inventory: {
        Args: { _inventory_id: string }
        Returns: Json
      }
      change_supply_link: {
        Args: {
          p_balance: string
          p_item: string
          p_order: string
          p_qty: number
          p_release: string
          p_request: string
        }
        Returns: string
      }
      check_delivery_arrived: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_request_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_upcoming_events: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_procurement_mail_checks: {
        Args: { p_org: string }
        Returns: {
          gmail_message_id: string
          gmail_thread_id: string
          id: string
          recipient: string
          reply_check_attempted_at: string
          sent_at: string
        }[]
      }
      cleanup_notification_dedup: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_notification_queue: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      configure_intelligence: {
        Args: {
          p_monthly: number
          p_org: string
          p_profiles: Json
          p_user: number
        }
        Returns: undefined
      }
      configure_intelligence_hybrid: {
        Args: {
          p_lovable: number
          p_monthly: number
          p_org: string
          p_profiles: Json
          p_user: number
        }
        Returns: undefined
      }
      configure_lovable_budget: {
        Args: { p_budget: number; p_org: string }
        Returns: undefined
      }
      confirm_intelligence_task: {
        Args: { p_hash: string; p_id: string; p_patch?: Json }
        Returns: string
      }
      confirm_issue_received: { Args: { _issue_id: string }; Returns: Json }
      confirm_request_qr_logistics: {
        Args: {
          _action: string
          _actual_arrival?: string
          _carrier?: string
          _organization_id: string
          _planned_arrival?: string
          _request_id: string
          _shipment_date?: string
        }
        Returns: Json
      }
      correct_receipt_receiver: {
        Args: { _batch: string; _name: string }
        Returns: undefined
      }
      create_arrival_check_tasks: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      create_material_purchase: {
        Args: {
          p_applicant: string
          p_date: string
          p_executor: string
          p_items: string[]
          p_object: string
          p_organization: string
          p_priority: string
          p_reason: string
          p_request_object: string
          p_title: string
        }
        Returns: string
      }
      crss_report_access: { Args: { org: string }; Returns: boolean }
      decide_crss_invoice: {
        Args: {
          decision: string
          request_key: string
          revision_comment: string
          source_document: string
          stamped_path: string
        }
        Returns: string
      }
      decide_crss_proposal: {
        Args: { decision: string; request_key: string }
        Returns: undefined
      }
      enqueue_ai_report_max: {
        Args: { p_key: string; p_org: string; p_text: string; p_type: string }
        Returns: boolean
      }
      enqueue_notification: {
        Args: {
          _dedup_suffix?: string
          _entity_id: string
          _entity_type: string
          _event_type: string
          _org_id: string
          _payload?: Json
          _text: string
        }
        Returns: number
      }
      ensure_user_initialized: {
        Args: { _org_name?: string }
        Returns: undefined
      }
      filter_element_stock: { Args: { _id: string }; Returns: number }
      finalize_trust_letter: {
        Args: {
          _carrier: string
          _org: string
          _path: string
          _payload: Json
          _requests: string[]
        }
        Returns: {
          carrier: string
          created_at: string
          created_by: string
          file_path: string
          id: string
          number: string
          organization_id: string
          payload: NonNullable<Json>
          request_ids: string[]
        }
        SetofOptions: {
          from: "*"
          to: "trust_letters"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      find_user_by_full_name: {
        Args: { _name: string; _org_id: string }
        Returns: string
      }
      get_client_org_id: { Args: { _user_id: string }; Returns: string }
      get_executor_buttons: { Args: { _org_id: string }; Returns: Json }
      get_invitation_by_token: {
        Args: { _token: string }
        Returns: {
          email: string
          expires_at: string
          id: string
          name: string
          organization_id: string
          used_at: string
        }[]
      }
      get_my_contact_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          phone: string
          telegram_user_id: number
        }[]
      }
      get_notification_mode: { Args: { _org_id: string }; Returns: string }
      get_org_subscription_limits: {
        Args: { _org_id: string }
        Returns: {
          max_requests_per_month: number
          max_users: number
          plan_name: string
        }[]
      }
      get_organization_safe: {
        Args: { _org_id: string }
        Returns: {
          contact_email: string
          contact_phone: string
          created_at: string
          description: string
          id: string
          logo_url: string
          name: string
          primary_color: string
          secondary_color: string
          telegram_auto_send_on_create: boolean
          telegram_auto_send_on_status_change: boolean
          updated_at: string
        }[]
      }
      get_subscription_safe: {
        Args: { _org_id: string }
        Returns: {
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          organization_id: string
          plan_id: string
          status: string
          trial_ends_at: string
          updated_at: string
        }[]
      }
      get_telegram_auto_send_settings: {
        Args: { _org_id: string }
        Returns: {
          auto_send_on_create: boolean
          auto_send_on_status_change: boolean
        }[]
      }
      get_telegram_credentials: {
        Args: { _org_id: string }
        Returns: {
          telegram_auto_send_on_create: boolean
          telegram_auto_send_on_status_change: boolean
          telegram_auto_send_to_procurement: boolean
          telegram_bot_token: string
          telegram_chat_id: string
          telegram_deadline_chat_id: string
          telegram_invoice_chat_id: string
          telegram_procurement_chat_id: string
        }[]
      }
      hard_delete_requests: { Args: { _ids: string[] }; Returns: number }
      has_active_subscription: { Args: { _org_id: string }; Returns: boolean }
      intelligence_current_user_allowed: {
        Args: { p_domain: string; p_org: string }
        Returns: boolean
      }
      intelligence_domain_allowed: {
        Args: { p_domain: string; p_org: string; p_user: string }
        Returns: boolean
      }
      intelligence_monthly_usage: {
        Args: { p_org: string }
        Returns: {
          charged_micro_usd: number
          input_tokens: number
          output_tokens: number
          profile: string
          requests: number
        }[]
      }
      intelligence_usage_by_provider: {
        Args: { p_org: string }
        Returns: {
          charged_micro_usd: number
          provider: string
          requests: number
        }[]
      }
      is_client: { Args: { _user_id: string }; Returns: boolean }
      is_telegram_configured: { Args: { _org_id: string }; Returns: boolean }
      log_audit_event: {
        Args: {
          _action: string
          _entity_id?: string
          _entity_type: string
          _new_values?: Json
          _old_values?: Json
          _organization_id: string
        }
        Returns: string
      }
      logistics_attention: {
        Args: { p_day: string; p_org: string }
        Returns: {
          description: string
          object_id: string
          reason: string
          request_id: string
        }[]
      }
      logistics_delay_details: {
        Args: { p_day: string; p_org: string }
        Returns: {
          days_late: number
          deadline: string
          description: string
          executor: string
          object_id: string
          reason: string
          request_id: string
        }[]
      }
      logistics_open_requests: {
        Args: { p_org: string }
        Returns: {
          actual_arrival_date: string | null
          amount: number | null
          amount_2: number | null
          amount_3: number | null
          applicant: string | null
          applicant_justification: string | null
          applicant_user_id: string | null
          archived: boolean
          availability_delivery_time: string | null
          awaiting_comment_from: string | null
          client_id: string | null
          comments: string | null
          commercial_offers: NonNullable<Json>
          contractor: string | null
          created_at: string | null
          created_by: string | null
          delivery_date: string | null
          description: string
          document_url: string | null
          document_urls: string[] | null
          equipment_id: string | null
          estimated_delivery_days: number | null
          executor: string | null
          id: string
          invoice_date: string | null
          invoice_number: string | null
          invoice_number_2: string | null
          invoice_number_3: string | null
          invoice_routed_at: string | null
          invoice_routed_by: string | null
          invoice_routing: string | null
          is_project: boolean
          object_id: string | null
          operation_type: string | null
          order_days: number | null
          organization_id: string | null
          parent_request_id: string | null
          payment_date: string | null
          payment_percent: number | null
          payment_percentage: number | null
          payment_status: string | null
          photo_url: string | null
          photo_urls: string[] | null
          planned_delivery_date: string | null
          priority: string | null
          product_id: string | null
          quantity: number | null
          received_by: string | null
          request_date: string
          request_number: string
          request_type: string | null
          reserve_on_warehouse: boolean | null
          shipment_date: string | null
          status: string
          telegram_message_id: number | null
          telegram_message_ids: number[] | null
          telegram_procurement_message_id: number | null
          transport_company: string | null
          unit: string | null
          updated_at: string | null
          warehouse_id: string | null
          waybill_number: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "requests"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      logistics_planning: {
        Args: { p_day: string; p_org: string }
        Returns: {
          kind: string
          object_id: string
          planned_date: string
          request_count: number
          route: string
        }[]
      }
      manual_warehouse_receipt: {
        Args: {
          _code: string
          _comment: string
          _kind: string
          _name: string
          _operation_key: string
          _quantity: number
          _unit: string
          _warehouse_id: string
        }
        Returns: Json
      }
      normalize_notification_link: { Args: { link: string }; Returns: string }
      planner_check_task_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      planner_notify_users: {
        Args: {
          _message: string
          _org: string
          _targets: string[]
          _task_id: string
          _title: string
        }
        Returns: undefined
      }
      planner_priority_label: { Args: { _p: string }; Returns: string }
      planner_status_label: { Args: { _s: string }; Returns: string }
      post_warehouse_document: { Args: { _document_id: string }; Returns: Json }
      post_warehouse_inventory: {
        Args: { _confirm: boolean; _inventory_id: string }
        Returns: Json
      }
      preview_agent_expense_transfer: {
        Args: { p_report: string; p_requests: string[] }
        Returns: Json
      }
      procurement_planned_stock: {
        Args: { p_org: string }
        Returns: {
          available: number
          object_id: string
          product_id: string
          warehouse_id: string
          warehouse_name: string
        }[]
      }
      receive_request_partial: {
        Args: {
          _confirm_discrepancy: boolean
          _lines: Json
          _operation_key: string
          _received_by: string
          _request_id: string
          _warehouse_id: string
        }
        Returns: Json
      }
      receive_request_with_receiver: {
        Args: {
          _confirm_discrepancy: boolean
          _lines: Json
          _operation_key: string
          _receiver_name: string
          _request_id: string
          _warehouse_id: string
        }
        Returns: Json
      }
      receive_warehouse_request: {
        Args: {
          _lines: Json
          _received_by: string
          _request_id: string
          _warehouse_id: string
        }
        Returns: Json
      }
      refresh_warehouse_inventory: {
        Args: { _inventory_id: string }
        Returns: Json
      }
      request_supply_options: { Args: { p_request: string }; Returns: Json }
      request_warehouse_insight: { Args: { _request: string }; Returns: Json }
      reserve_intelligence_audio: {
        Args: { p_fee: number; p_org: string; p_user: string }
        Returns: {
          max_output_tokens: number
          model: string
          provider: string
          reservation_id: string
        }[]
      }
      reserve_intelligence_deep_usage: {
        Args: {
          p_input: number
          p_org: string
          p_output: number
          p_user: string
        }
        Returns: {
          max_output_tokens: number
          model: string
          provider: string
          reservation_id: string
        }[]
      }
      reserve_intelligence_search: {
        Args: {
          p_input: number
          p_org: string
          p_output: number
          p_user: string
        }
        Returns: {
          max_output_tokens: number
          model: string
          provider: string
          reservation_id: string
        }[]
      }
      reserve_intelligence_usage: {
        Args: {
          p_input: number
          p_org: string
          p_output: number
          p_profile: string
          p_user: string
        }
        Returns: {
          max_output_tokens: number
          model: string
          provider: string
          reservation_id: string
        }[]
      }
      run_executive_automation: { Args: { p_now?: string }; Returns: undefined }
      run_logistics_automation: { Args: { p_now?: string }; Returns: number }
      save_material_statement_rows: {
        Args: { p_organization: string; p_rows: Json; p_statement: string }
        Returns: undefined
      }
      seed_notification_routing: {
        Args: { _org_id: string }
        Returns: undefined
      }
      set_inventory_count: {
        Args: {
          _counted: number
          _inventory_id: string
          _reason: string
          _unit_id: string
        }
        Returns: Json
      }
      set_warehouse_archived: {
        Args: { _archived: boolean; _warehouse_id: string }
        Returns: Json
      }
      settle_intelligence_search: {
        Args: { p_id: string; p_input: number; p_output: number }
        Returns: undefined
      }
      settle_intelligence_usage: {
        Args: {
          p_failed: boolean
          p_id: string
          p_input: number
          p_output: number
        }
        Returns: undefined
      }
      simple_warehouse_operation:
        | {
            Args: {
              _equipment_id: string
              _from_warehouse_id: string
              _operation_date: string
              _operation_key: string
              _quantity: number
              _recipient: string
              _type: string
              _unit_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              _equipment_id: string
              _from_warehouse_id: string
              _object_id: string
              _operation_date: string
              _operation_key: string
              _quantity: number
              _recipient: string
              _to_warehouse_id: string
              _type: string
              _unit_id: string
            }
            Returns: Json
          }
      spare_part_stock: { Args: { _id: string }; Returns: number }
      start_warehouse_inventory: {
        Args: { _warehouse_id: string }
        Returns: Json
      }
      supply_evidence: {
        Args: { it: string; ord: string; req: string }
        Returns: string
      }
      telegram_bot_configured: { Args: { _org_id: string }; Returns: boolean }
      tick_crm_automation: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      tick_procurement_mail: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      trust_storage_org: { Args: { _name: string }; Returns: string }
      user_can_create_requests: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_edit_requests: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_manage_tasks: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_read_org_requests: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_see_all_tasks: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_use_qr_warehouse: {
        Args: { _org: string; _user: string }
        Returns: boolean
      }
      user_can_view_request: {
        Args: { _applicant_user_id: string; _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_has_org_access: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_has_org_role: {
        Args: {
          _org_id: string
          _role: Database["public"]["Enums"]["organization_role"]
          _user_id: string
        }
        Returns: boolean
      }
      user_has_permission: {
        Args: { _org_id: string; _permission_key: string; _user_id: string }
        Returns: boolean
      }
      user_has_planner_access: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      user_is_org_admin: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      verify_crm_automation_hook: {
        Args: { candidate: string }
        Returns: boolean
      }
      verify_push_hook_secret: { Args: { candidate: string }; Returns: boolean }
      warehouse_apply_delta: {
        Args: {
          _actor: string
          _cell: string
          _delta: number
          _doc: string
          _line: string
          _op: string
          _org: string
          _unit: string
          _wh: string
        }
        Returns: number
      }
      warehouse_issue: {
        Args: {
          _equipment_id: string
          _from_warehouse_id: string
          _note: string
          _object_id: string
          _operation_date: string
          _operation_key: string
          _quantity: number
          _recipient: string
          _recipient_user_id: string
          _unit_id: string
        }
        Returns: Json
      }
      warehouse_issue_and_consume: {
        Args: {
          _equipment_id: string
          _from_warehouse_id: string
          _note: string
          _object_id: string
          _operation_date: string
          _operation_key: string
          _quantity: number
          _recipient: string
          _recipient_user_id: string
          _unit_id: string
        }
        Returns: Json
      }
      warehouse_issue_usage: {
        Args: {
          _equipment_id: string
          _issue_id: string
          _kind: string
          _note: string
          _operation_date: string
          _operation_key: string
          _quantity: number
        }
        Returns: Json
      }
      warehouse_next_number: { Args: { _org: string }; Returns: string }
      warehouse_return_issue: {
        Args: {
          _condition: string
          _issue_id: string
          _note: string
          _operation_key: string
          _quantity: number
          _warehouse_id: string
        }
        Returns: Json
      }
      warehouse_reverse_operation: {
        Args: {
          _id: string
          _kind: string
          _operation_key: string
          _reason: string
        }
        Returns: Json
      }
    }
    Enums: {
      organization_role: "owner" | "admin" | "member" | "editor" | "viewer"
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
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
      organization_role: ["owner", "admin", "member", "editor", "viewer"],
    },
  },
} as const
