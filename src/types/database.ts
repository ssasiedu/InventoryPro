// Generated from the InventoryPro schema (supabase/migrations). Regenerate with: npm run gen:types
/* eslint-disable */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      account_transfers: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          from_account_id: string
          to_account_id: string
          amount: number
          charges: number
          reference: string | null
          purpose: string
          status: Database["public"]["Enums"]["doc_status"]
          journal_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          from_account_id: string
          to_account_id: string
          amount: number
          charges?: number
          reference?: string | null
          purpose?: string
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          from_account_id?: string
          to_account_id?: string
          amount?: number
          charges?: number
          reference?: string | null
          purpose?: string
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      accounts: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          account_type: Database["public"]["Enums"]["account_type"]
          sub_type: string | null
          parent_id: string | null
          is_cash_bank: boolean
          control_type: string | null
          is_postable: boolean
          is_memo: boolean
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          account_type: Database["public"]["Enums"]["account_type"]
          sub_type?: string | null
          parent_id?: string | null
          is_cash_bank?: boolean
          control_type?: string | null
          is_postable?: boolean
          is_memo?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          account_type?: Database["public"]["Enums"]["account_type"]
          sub_type?: string | null
          parent_id?: string | null
          is_cash_bank?: boolean
          control_type?: string | null
          is_postable?: boolean
          is_memo?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      approval_log: {
        Row: {
          id: number
          approval_id: string
          org_id: string
          action: string
          actor: string | null
          comment: string | null
          at: string
        }
        Insert: {
          id?: number
          approval_id: string
          org_id: string
          action: string
          actor?: string | null
          comment?: string | null
          at?: string
        }
        Update: {
          id?: number
          approval_id?: string
          org_id?: string
          action?: string
          actor?: string | null
          comment?: string | null
          at?: string
        }
        Relationships: []
      }
      approval_rules: {
        Row: {
          id: string
          org_id: string
          code: string
          description: string
          threshold: number
          approver_permission: string
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          description: string
          threshold?: number
          approver_permission: string
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          description?: string
          threshold?: number
          approver_permission?: string
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      approvals: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          rule_code: string
          doc_type: string
          doc_id: string
          doc_no: string | null
          amount: number | null
          details: Json
          status: Database["public"]["Enums"]["approval_status"]
          requested_by: string | null
          requested_at: string
          decided_by: string | null
          decided_at: string | null
          decision_comment: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          rule_code: string
          doc_type: string
          doc_id: string
          doc_no?: string | null
          amount?: number | null
          details?: Json
          status?: Database["public"]["Enums"]["approval_status"]
          requested_by?: string | null
          requested_at?: string
          decided_by?: string | null
          decided_at?: string | null
          decision_comment?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          rule_code?: string
          doc_type?: string
          doc_id?: string
          doc_no?: string | null
          amount?: number | null
          details?: Json
          status?: Database["public"]["Enums"]["approval_status"]
          requested_by?: string | null
          requested_at?: string
          decided_by?: string | null
          decided_at?: string | null
          decision_comment?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      attachments: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          entity_type: string
          entity_id: string
          bucket: string
          path: string
          file_name: string
          mime_type: string | null
          size_bytes: number | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          entity_type: string
          entity_id: string
          bucket?: string
          path: string
          file_name: string
          mime_type?: string | null
          size_bytes?: number | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          entity_type?: string
          entity_id?: string
          bucket?: string
          path?: string
          file_name?: string
          mime_type?: string | null
          size_bytes?: number | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      attendance_corrections: {
        Row: {
          id: string
          org_id: string
          log_id: string
          old_values: Json
          new_values: Json
          reason: string
          corrected_by: string
          corrected_at: string
        }
        Insert: {
          id?: string
          org_id: string
          log_id: string
          old_values: Json
          new_values: Json
          reason: string
          corrected_by: string
          corrected_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          log_id?: string
          old_values?: Json
          new_values?: Json
          reason?: string
          corrected_by?: string
          corrected_at?: string
        }
        Relationships: []
      }
      attendance_logs: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          employee_id: string
          work_date: string
          check_in_at: string
          check_out_at: string | null
          in_lat: number | null
          in_lng: number | null
          out_lat: number | null
          out_lng: number | null
          in_distance_m: number | null
          out_distance_m: number | null
          selfie_in_path: string | null
          selfie_out_path: string | null
          via_kiosk: boolean
          expected_start: string | null
          expected_end: string | null
          late_minutes: number
          early_leave_minutes: number
          is_late: boolean
          is_early_leave: boolean
          out_of_geofence: boolean
          missed_checkout: boolean
          auto_closed: boolean
          corrected: boolean
          worked_minutes: number | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          employee_id: string
          work_date: string
          check_in_at: string
          check_out_at?: string | null
          in_lat?: number | null
          in_lng?: number | null
          out_lat?: number | null
          out_lng?: number | null
          in_distance_m?: number | null
          out_distance_m?: number | null
          selfie_in_path?: string | null
          selfie_out_path?: string | null
          via_kiosk?: boolean
          expected_start?: string | null
          expected_end?: string | null
          late_minutes?: number
          early_leave_minutes?: number
          is_late?: boolean
          is_early_leave?: boolean
          out_of_geofence?: boolean
          missed_checkout?: boolean
          auto_closed?: boolean
          corrected?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          employee_id?: string
          work_date?: string
          check_in_at?: string
          check_out_at?: string | null
          in_lat?: number | null
          in_lng?: number | null
          out_lat?: number | null
          out_lng?: number | null
          in_distance_m?: number | null
          out_distance_m?: number | null
          selfie_in_path?: string | null
          selfie_out_path?: string | null
          via_kiosk?: boolean
          expected_start?: string | null
          expected_end?: string | null
          late_minutes?: number
          early_leave_minutes?: number
          is_late?: boolean
          is_early_leave?: boolean
          out_of_geofence?: boolean
          missed_checkout?: boolean
          auto_closed?: boolean
          corrected?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      attendance_months: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          year: number
          month: number
          status: string
          snapshot: Json
          approved_by: string
          approved_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          year: number
          month: number
          status?: string
          snapshot: Json
          approved_by: string
          approved_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          year?: number
          month?: number
          status?: string
          snapshot?: Json
          approved_by?: string
          approved_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          id: number
          org_id: string | null
          table_name: string
          record_id: string | null
          action: string
          actor: string | null
          at: string
          old_values: Json | null
          new_values: Json | null
          changed_fields: string[] | null
        }
        Insert: {
          id?: number
          org_id?: string | null
          table_name: string
          record_id?: string | null
          action: string
          actor?: string | null
          at?: string
          old_values?: Json | null
          new_values?: Json | null
          changed_fields?: string[] | null
        }
        Update: {
          id?: number
          org_id?: string | null
          table_name?: string
          record_id?: string | null
          action?: string
          actor?: string | null
          at?: string
          old_values?: Json | null
          new_values?: Json | null
          changed_fields?: string[] | null
        }
        Relationships: []
      }
      bank_accounts: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          name: string
          kind: string
          bank_name: string | null
          account_no: string | null
          gl_account_id: string
          is_default_for: string[]
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          name: string
          kind: string
          bank_name?: string | null
          account_no?: string | null
          gl_account_id: string
          is_default_for?: string[]
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          name?: string
          kind?: string
          bank_name?: string | null
          account_no?: string | null
          gl_account_id?: string
          is_default_for?: string[]
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      bank_statement_lines: {
        Row: {
          id: string
          org_id: string
          statement_id: string
          txn_date: string
          description: string | null
          reference: string | null
          debit: number
          credit: number
          status: string
          matched_journal_line_id: string | null
          posted_journal_id: string | null
          match_score: number | null
        }
        Insert: {
          id?: string
          org_id: string
          statement_id: string
          txn_date: string
          description?: string | null
          reference?: string | null
          debit?: number
          credit?: number
          status?: string
          matched_journal_line_id?: string | null
          posted_journal_id?: string | null
          match_score?: number | null
        }
        Update: {
          id?: string
          org_id?: string
          statement_id?: string
          txn_date?: string
          description?: string | null
          reference?: string | null
          debit?: number
          credit?: number
          status?: string
          matched_journal_line_id?: string | null
          posted_journal_id?: string | null
          match_score?: number | null
        }
        Relationships: []
      }
      bank_statements: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          bank_account_id: string
          statement_from: string
          statement_to: string
          opening_balance: number
          closing_balance: number
          file_name: string | null
          status: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          bank_account_id: string
          statement_from: string
          statement_to: string
          opening_balance?: number
          closing_balance?: number
          file_name?: string | null
          status?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          bank_account_id?: string
          statement_from?: string
          statement_to?: string
          opening_balance?: number
          closing_balance?: number
          file_name?: string | null
          status?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      bins: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          warehouse_id: string
          code: string
          description: string | null
          bin_type: Database["public"]["Enums"]["bin_type"]
          is_sellable: boolean
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          warehouse_id: string
          code: string
          description?: string | null
          bin_type?: Database["public"]["Enums"]["bin_type"]
          is_sellable?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          warehouse_id?: string
          code?: string
          description?: string | null
          bin_type?: Database["public"]["Enums"]["bin_type"]
          is_sellable?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      branches: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          address: string | null
          phone: string | null
          email: string | null
          gps_lat: number | null
          gps_lng: number | null
          geofence_radius_m: number
          default_warehouse_id: string | null
          default_sales_bin_id: string | null
          in_transit_bin_id: string | null
          allow_negative_stock: boolean
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          address?: string | null
          phone?: string | null
          email?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          geofence_radius_m?: number
          default_warehouse_id?: string | null
          default_sales_bin_id?: string | null
          in_transit_bin_id?: string | null
          allow_negative_stock?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          address?: string | null
          phone?: string | null
          email?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          geofence_radius_m?: number
          default_warehouse_id?: string | null
          default_sales_bin_id?: string | null
          in_transit_bin_id?: string | null
          allow_negative_stock?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      budgets: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          account_id: string
          year: number
          month: number
          amount: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          account_id: string
          year: number
          month: number
          amount: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          account_id?: string
          year?: number
          month?: number
          amount?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      changelog_entries: {
        Row: {
          id: string
          version: string
          released_on: string
          title: string
          body: string
        }
        Insert: {
          id?: string
          version: string
          released_on: string
          title: string
          body: string
        }
        Update: {
          id?: string
          version?: string
          released_on?: string
          title?: string
          body?: string
        }
        Relationships: []
      }
      cheque_events: {
        Row: {
          id: number
          org_id: string
          branch_id: string
          cheque_id: string
          event: string
          at: string
          actor: string | null
          notes: string | null
          data: Json
        }
        Insert: {
          id?: number
          org_id: string
          branch_id: string
          cheque_id: string
          event: string
          at?: string
          actor?: string | null
          notes?: string | null
          data?: Json
        }
        Update: {
          id?: number
          org_id?: string
          branch_id?: string
          cheque_id?: string
          event?: string
          at?: string
          actor?: string | null
          notes?: string | null
          data?: Json
        }
        Relationships: []
      }
      cheques: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          customer_id: string
          cheque_no: string
          drawer_name: string
          drawer_bank: string
          drawer_bank_branch: string | null
          cheque_date: string
          amount: number
          receiving_account_id: string
          scan_path: string | null
          status: Database["public"]["Enums"]["cheque_status"]
          received_on: string
          deposited_on: string | null
          clearing_due_on: string
          cleared_on: string | null
          bank_ref: string | null
          bounced_on: string | null
          bounce_reason: string | null
          bank_charges: number
          rebill_invoice_id: string | null
          receipt_id: string | null
          planned_allocations: Json
          replaced_by_id: string | null
          last_alerted_on: string | null
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          customer_id: string
          cheque_no: string
          drawer_name: string
          drawer_bank: string
          drawer_bank_branch?: string | null
          cheque_date: string
          amount: number
          receiving_account_id: string
          scan_path?: string | null
          status?: Database["public"]["Enums"]["cheque_status"]
          received_on?: string
          deposited_on?: string | null
          clearing_due_on: string
          cleared_on?: string | null
          bank_ref?: string | null
          bounced_on?: string | null
          bounce_reason?: string | null
          bank_charges?: number
          rebill_invoice_id?: string | null
          receipt_id?: string | null
          planned_allocations?: Json
          replaced_by_id?: string | null
          last_alerted_on?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          customer_id?: string
          cheque_no?: string
          drawer_name?: string
          drawer_bank?: string
          drawer_bank_branch?: string | null
          cheque_date?: string
          amount?: number
          receiving_account_id?: string
          scan_path?: string | null
          status?: Database["public"]["Enums"]["cheque_status"]
          received_on?: string
          deposited_on?: string | null
          clearing_due_on?: string
          cleared_on?: string | null
          bank_ref?: string | null
          bounced_on?: string | null
          bounce_reason?: string | null
          bank_charges?: number
          rebill_invoice_id?: string | null
          receipt_id?: string | null
          planned_allocations?: Json
          replaced_by_id?: string | null
          last_alerted_on?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      comments: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          entity_type: string
          entity_id: string
          body: string
          mentions: string[]
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          entity_type: string
          entity_id: string
          body: string
          mentions?: string[]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          entity_type?: string
          entity_id?: string
          body?: string
          mentions?: string[]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cost_history: {
        Row: {
          id: number
          org_id: string
          product_id: string
          old_cost: number | null
          new_cost: number
          source_type: string | null
          source_id: string | null
          changed_at: string
          changed_by: string | null
        }
        Insert: {
          id?: number
          org_id: string
          product_id: string
          old_cost?: number | null
          new_cost: number
          source_type?: string | null
          source_id?: string | null
          changed_at?: string
          changed_by?: string | null
        }
        Update: {
          id?: number
          org_id?: string
          product_id?: string
          old_cost?: number | null
          new_cost?: number
          source_type?: string | null
          source_id?: string | null
          changed_at?: string
          changed_by?: string | null
        }
        Relationships: []
      }
      credit_note_lines: {
        Row: {
          id: string
          org_id: string
          credit_note_id: string
          line_no: number
          invoice_line_id: string | null
          product_id: string | null
          description: string | null
          bin_id: string | null
          qty: number
          unit_price: number
          price_includes_tax: boolean
          tax_class: Database["public"]["Enums"]["tax_class"]
          taxable: number
          unit_cost: number | null
          serials: string[]
        }
        Insert: {
          id?: string
          org_id: string
          credit_note_id: string
          line_no: number
          invoice_line_id?: string | null
          product_id?: string | null
          description?: string | null
          bin_id?: string | null
          qty: number
          unit_price: number
          price_includes_tax?: boolean
          tax_class?: Database["public"]["Enums"]["tax_class"]
          taxable?: number
          unit_cost?: number | null
          serials?: string[]
        }
        Update: {
          id?: string
          org_id?: string
          credit_note_id?: string
          line_no?: number
          invoice_line_id?: string | null
          product_id?: string | null
          description?: string | null
          bin_id?: string | null
          qty?: number
          unit_price?: number
          price_includes_tax?: boolean
          tax_class?: Database["public"]["Enums"]["tax_class"]
          taxable?: number
          unit_cost?: number | null
          serials?: string[]
        }
        Relationships: []
      }
      credit_notes: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          customer_id: string
          invoice_id: string | null
          reason: string
          restock: boolean
          refund_method: Database["public"]["Enums"]["payment_method"] | null
          refund_account_id: string | null
          is_void: boolean
          status: Database["public"]["Enums"]["doc_status"]
          subtotal: number
          taxable_total: number
          tax_total: number
          grand_total: number
          cost_total: number
          taxes: Json
          journal_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          customer_id: string
          invoice_id?: string | null
          reason: string
          restock?: boolean
          refund_method?: Database["public"]["Enums"]["payment_method"] | null
          refund_account_id?: string | null
          is_void?: boolean
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          cost_total?: number
          taxes?: Json
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          customer_id?: string
          invoice_id?: string | null
          reason?: string
          restock?: boolean
          refund_method?: Database["public"]["Enums"]["payment_method"] | null
          refund_account_id?: string | null
          is_void?: boolean
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          cost_total?: number
          taxes?: Json
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      crm_activities: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          lead_id: string | null
          customer_id: string | null
          kind: string
          subject: string
          body: string | null
          due_at: string | null
          reminder_at: string | null
          done_at: string | null
          assigned_to: string | null
          reminded_at: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          lead_id?: string | null
          customer_id?: string | null
          kind: string
          subject: string
          body?: string | null
          due_at?: string | null
          reminder_at?: string | null
          done_at?: string | null
          assigned_to?: string | null
          reminded_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          lead_id?: string | null
          customer_id?: string | null
          kind?: string
          subject?: string
          body?: string | null
          due_at?: string | null
          reminder_at?: string | null
          done_at?: string | null
          assigned_to?: string | null
          reminded_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      crm_leads: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          name: string
          company: string | null
          phone: string | null
          email: string | null
          source: string
          interest: string | null
          product_ids: string[]
          estimated_value: number
          probability: number | null
          expected_close_date: string | null
          owner_id: string | null
          tags: string[]
          next_follow_up: string | null
          stage_id: string
          sort_order: number
          lost_reason: string | null
          won_at: string | null
          lost_at: string | null
          customer_id: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          name: string
          company?: string | null
          phone?: string | null
          email?: string | null
          source?: string
          interest?: string | null
          product_ids?: string[]
          estimated_value?: number
          probability?: number | null
          expected_close_date?: string | null
          owner_id?: string | null
          tags?: string[]
          next_follow_up?: string | null
          stage_id: string
          sort_order?: number
          lost_reason?: string | null
          won_at?: string | null
          lost_at?: string | null
          customer_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          name?: string
          company?: string | null
          phone?: string | null
          email?: string | null
          source?: string
          interest?: string | null
          product_ids?: string[]
          estimated_value?: number
          probability?: number | null
          expected_close_date?: string | null
          owner_id?: string | null
          tags?: string[]
          next_follow_up?: string | null
          stage_id?: string
          sort_order?: number
          lost_reason?: string | null
          won_at?: string | null
          lost_at?: string | null
          customer_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      crm_stage_history: {
        Row: {
          id: number
          org_id: string
          branch_id: string
          lead_id: string
          from_stage_id: string | null
          to_stage_id: string
          reason: string | null
          at: string
          actor: string | null
        }
        Insert: {
          id?: number
          org_id: string
          branch_id: string
          lead_id: string
          from_stage_id?: string | null
          to_stage_id: string
          reason?: string | null
          at?: string
          actor?: string | null
        }
        Update: {
          id?: number
          org_id?: string
          branch_id?: string
          lead_id?: string
          from_stage_id?: string | null
          to_stage_id?: string
          reason?: string | null
          at?: string
          actor?: string | null
        }
        Relationships: []
      }
      crm_stages: {
        Row: {
          id: string
          org_id: string
          name: string
          sort_order: number
          probability: number | null
          is_won: boolean
          is_lost: boolean
          color: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          sort_order: number
          probability?: number | null
          is_won?: boolean
          is_lost?: boolean
          color?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          sort_order?: number
          probability?: number | null
          is_won?: boolean
          is_lost?: boolean
          color?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      customer_contacts: {
        Row: {
          id: string
          org_id: string
          customer_id: string
          name: string
          role: string | null
          phone: string | null
          email: string | null
          portal_enabled: boolean
          is_primary: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          customer_id: string
          name: string
          role?: string | null
          phone?: string | null
          email?: string | null
          portal_enabled?: boolean
          is_primary?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          customer_id?: string
          name?: string
          role?: string | null
          phone?: string | null
          email?: string | null
          portal_enabled?: boolean
          is_primary?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      customer_refunds: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          customer_id: string
          credit_note_id: string | null
          advance_receipt_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          amount: number
          refunded_on: string
          gl_account_id: string | null
          journal_id: string | null
          reason: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          customer_id: string
          credit_note_id?: string | null
          advance_receipt_id?: string | null
          method: Database["public"]["Enums"]["payment_method"]
          amount: number
          refunded_on: string
          gl_account_id?: string | null
          journal_id?: string | null
          reason?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          customer_id?: string
          credit_note_id?: string | null
          advance_receipt_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          amount?: number
          refunded_on?: string
          gl_account_id?: string | null
          journal_id?: string | null
          reason?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      customers: {
        Row: {
          id: string
          org_id: string
          code: string
          customer_type: Database["public"]["Enums"]["customer_type"]
          first_name: string | null
          last_name: string | null
          trading_name: string | null
          display_name: string | null
          registration_no: string | null
          tin: string | null
          phone: string | null
          phone2: string | null
          email: string | null
          date_of_birth: string | null
          ghana_card_no: string | null
          address: string | null
          digital_address: string | null
          gps_lat: number | null
          gps_lng: number | null
          billing_address: string | null
          delivery_address: string | null
          price_tier_id: string
          credit_limit: number
          payment_terms_id: string | null
          credit_mode: Database["public"]["Enums"]["credit_mode"]
          block_when_overdue_days: number | null
          is_tax_exempt: boolean
          exemption_cert_no: string | null
          exemption_expiry: string | null
          exemption_cert_path: string | null
          wht_applicable: boolean
          home_branch_id: string | null
          sales_rep_id: string | null
          tags: string[]
          sms_opt_in: boolean
          sms_opted_out_at: string | null
          preferred_print_format: string | null
          is_walk_in: boolean
          walk_in_branch_id: string | null
          bounced_cheque_count: number
          loyalty_points: number
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          customer_type?: Database["public"]["Enums"]["customer_type"]
          first_name?: string | null
          last_name?: string | null
          trading_name?: string | null
          registration_no?: string | null
          tin?: string | null
          phone?: string | null
          phone2?: string | null
          email?: string | null
          date_of_birth?: string | null
          ghana_card_no?: string | null
          address?: string | null
          digital_address?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          billing_address?: string | null
          delivery_address?: string | null
          price_tier_id: string
          credit_limit?: number
          payment_terms_id?: string | null
          credit_mode?: Database["public"]["Enums"]["credit_mode"]
          block_when_overdue_days?: number | null
          is_tax_exempt?: boolean
          exemption_cert_no?: string | null
          exemption_expiry?: string | null
          exemption_cert_path?: string | null
          wht_applicable?: boolean
          home_branch_id?: string | null
          sales_rep_id?: string | null
          tags?: string[]
          sms_opt_in?: boolean
          sms_opted_out_at?: string | null
          preferred_print_format?: string | null
          is_walk_in?: boolean
          walk_in_branch_id?: string | null
          bounced_cheque_count?: number
          loyalty_points?: number
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          customer_type?: Database["public"]["Enums"]["customer_type"]
          first_name?: string | null
          last_name?: string | null
          trading_name?: string | null
          registration_no?: string | null
          tin?: string | null
          phone?: string | null
          phone2?: string | null
          email?: string | null
          date_of_birth?: string | null
          ghana_card_no?: string | null
          address?: string | null
          digital_address?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          billing_address?: string | null
          delivery_address?: string | null
          price_tier_id?: string
          credit_limit?: number
          payment_terms_id?: string | null
          credit_mode?: Database["public"]["Enums"]["credit_mode"]
          block_when_overdue_days?: number | null
          is_tax_exempt?: boolean
          exemption_cert_no?: string | null
          exemption_expiry?: string | null
          exemption_cert_path?: string | null
          wht_applicable?: boolean
          home_branch_id?: string | null
          sales_rep_id?: string | null
          tags?: string[]
          sms_opt_in?: boolean
          sms_opted_out_at?: string | null
          preferred_print_format?: string | null
          is_walk_in?: boolean
          walk_in_branch_id?: string | null
          bounced_cheque_count?: number
          loyalty_points?: number
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      debit_note_lines: {
        Row: {
          id: string
          org_id: string
          debit_note_id: string
          line_no: number
          product_id: string
          bin_id: string
          qty: number
          unit_cost: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          line_total: number | null
        }
        Insert: {
          id?: string
          org_id: string
          debit_note_id: string
          line_no?: number
          product_id: string
          bin_id: string
          qty: number
          unit_cost: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
        }
        Update: {
          id?: string
          org_id?: string
          debit_note_id?: string
          line_no?: number
          product_id?: string
          bin_id?: string
          qty?: number
          unit_cost?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
        }
        Relationships: []
      }
      debit_notes: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          vendor_id: string
          bill_id: string | null
          reason: string
          status: Database["public"]["Enums"]["doc_status"]
          subtotal: number
          tax_total: number
          grand_total: number
          journal_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          vendor_id: string
          bill_id?: string | null
          reason: string
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          tax_total?: number
          grand_total?: number
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          vendor_id?: string
          bill_id?: string | null
          reason?: string
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          tax_total?: number
          grand_total?: number
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      delivery_notes: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          invoice_id: string
          delivery_address: string | null
          recipient_name: string | null
          recipient_phone: string | null
          job_order_id: string | null
          status: string
          delivered_at: string | null
          signature_path: string | null
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          invoice_id: string
          delivery_address?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          job_order_id?: string | null
          status?: string
          delivered_at?: string | null
          signature_path?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          invoice_id?: string
          delivery_address?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          job_order_id?: string | null
          status?: string
          delivered_at?: string | null
          signature_path?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      discount_overrides: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          invoice_id: string
          discount_amount: number
          discount_pct: number
          limit_pct: number
          method: string
          approved_by: string
          requested_by: string | null
          approval_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          invoice_id: string
          discount_amount: number
          discount_pct: number
          limit_pct: number
          method: string
          approved_by: string
          requested_by?: string | null
          approval_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          invoice_id?: string
          discount_amount?: number
          discount_pct?: number
          limit_pct?: number
          method?: string
          approved_by?: string
          requested_by?: string | null
          approval_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      driver_earnings: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          driver_id: string
          job_id: string | null
          kind: string
          amount: number
          earned_on: string
          description: string | null
          payout_id: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          driver_id: string
          job_id?: string | null
          kind: string
          amount: number
          earned_on: string
          description?: string | null
          payout_id?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          driver_id?: string
          job_id?: string | null
          kind?: string
          amount?: number
          earned_on?: string
          description?: string | null
          payout_id?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      driver_payout_lines: {
        Row: {
          id: string
          org_id: string
          payout_id: string
          driver_id: string
          jobs_count: number
          gross: number
          deductions: number
          net: number
          jobs: Json
        }
        Insert: {
          id?: string
          org_id: string
          payout_id: string
          driver_id: string
          jobs_count: number
          gross: number
          deductions?: number
          net: number
          jobs?: Json
        }
        Update: {
          id?: string
          org_id?: string
          payout_id?: string
          driver_id?: string
          jobs_count?: number
          gross?: number
          deductions?: number
          net?: number
          jobs?: Json
        }
        Relationships: []
      }
      driver_payouts: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          period_start: string
          period_end: string
          status: Database["public"]["Enums"]["doc_status"]
          gross_total: number
          deductions_total: number
          net_total: number
          journal_id: string | null
          paid_at: string | null
          paid_method: Database["public"]["Enums"]["payment_method"] | null
          paid_account_id: string | null
          pay_journal_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          period_start: string
          period_end: string
          status?: Database["public"]["Enums"]["doc_status"]
          gross_total?: number
          deductions_total?: number
          net_total?: number
          journal_id?: string | null
          paid_at?: string | null
          paid_method?: Database["public"]["Enums"]["payment_method"] | null
          paid_account_id?: string | null
          pay_journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          period_start?: string
          period_end?: string
          status?: Database["public"]["Enums"]["doc_status"]
          gross_total?: number
          deductions_total?: number
          net_total?: number
          journal_id?: string | null
          paid_at?: string | null
          paid_method?: Database["public"]["Enums"]["payment_method"] | null
          paid_account_id?: string | null
          pay_journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      drivers: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          employee_id: string | null
          full_name: string
          phone: string
          licence_no: string
          licence_class: string | null
          licence_issued_on: string | null
          licence_expiry: string
          licence_scan_path: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          assigned_vehicle_id: string | null
          status: string
          portal_enabled: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          employee_id?: string | null
          full_name: string
          phone: string
          licence_no: string
          licence_class?: string | null
          licence_issued_on?: string | null
          licence_expiry: string
          licence_scan_path?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          assigned_vehicle_id?: string | null
          status?: string
          portal_enabled?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          employee_id?: string | null
          full_name?: string
          phone?: string
          licence_no?: string
          licence_class?: string | null
          licence_issued_on?: string | null
          licence_expiry?: string
          licence_scan_path?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          assigned_vehicle_id?: string | null
          status?: string
          portal_enabled?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      employee_documents: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          employee_id: string
          doc_type: string
          file_path: string
          expires_on: string | null
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          employee_id: string
          doc_type: string
          file_path: string
          expires_on?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          employee_id?: string
          doc_type?: string
          file_path?: string
          expires_on?: string | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      employee_history: {
        Row: {
          id: number
          org_id: string
          employee_id: string
          event: string
          details: Json | null
          at: string
          actor: string | null
        }
        Insert: {
          id?: number
          org_id: string
          employee_id: string
          event: string
          details?: Json | null
          at?: string
          actor?: string | null
        }
        Update: {
          id?: number
          org_id?: string
          employee_id?: string
          event?: string
          details?: Json | null
          at?: string
          actor?: string | null
        }
        Relationships: []
      }
      employees: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          staff_id: string
          first_name: string
          last_name: string
          other_names: string | null
          full_name: string | null
          photo_path: string | null
          date_of_birth: string | null
          gender: string | null
          phone: string | null
          email: string | null
          address: string | null
          ghana_card_no: string | null
          ssnit_no: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          next_of_kin_name: string | null
          next_of_kin_phone: string | null
          next_of_kin_relation: string | null
          department: string | null
          job_title: string | null
          manager_id: string | null
          employment_type: string
          start_date: string | null
          end_date: string | null
          salary_basis: string | null
          bank_name: string | null
          bank_account_no: string | null
          momo_number: string | null
          shift_id: string | null
          kiosk_pin_hash: string | null
          status: Database["public"]["Enums"]["employment_status"]
          sms_opt_in: boolean
          portal_enabled: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          staff_id: string
          first_name: string
          last_name: string
          other_names?: string | null
          photo_path?: string | null
          date_of_birth?: string | null
          gender?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          ghana_card_no?: string | null
          ssnit_no?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relation?: string | null
          department?: string | null
          job_title?: string | null
          manager_id?: string | null
          employment_type?: string
          start_date?: string | null
          end_date?: string | null
          salary_basis?: string | null
          bank_name?: string | null
          bank_account_no?: string | null
          momo_number?: string | null
          shift_id?: string | null
          kiosk_pin_hash?: string | null
          status?: Database["public"]["Enums"]["employment_status"]
          sms_opt_in?: boolean
          portal_enabled?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          staff_id?: string
          first_name?: string
          last_name?: string
          other_names?: string | null
          photo_path?: string | null
          date_of_birth?: string | null
          gender?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          ghana_card_no?: string | null
          ssnit_no?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relation?: string | null
          department?: string | null
          job_title?: string | null
          manager_id?: string | null
          employment_type?: string
          start_date?: string | null
          end_date?: string | null
          salary_basis?: string | null
          bank_name?: string | null
          bank_account_no?: string | null
          momo_number?: string | null
          shift_id?: string | null
          kiosk_pin_hash?: string | null
          status?: Database["public"]["Enums"]["employment_status"]
          sms_opt_in?: boolean
          portal_enabled?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      expenses: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          account_id: string
          vendor_id: string | null
          payee: string | null
          description: string
          amount: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          tax_amount: number
          total: number
          paid_from_id: string
          receipt_path: string | null
          is_petty_cash: boolean
          vehicle_id: string | null
          job_order_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          journal_id: string | null
          approved_by: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          account_id: string
          vendor_id?: string | null
          payee?: string | null
          description: string
          amount: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          tax_amount?: number
          total?: number
          paid_from_id: string
          receipt_path?: string | null
          is_petty_cash?: boolean
          vehicle_id?: string | null
          job_order_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          approved_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          account_id?: string
          vendor_id?: string | null
          payee?: string | null
          description?: string
          amount?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          tax_amount?: number
          total?: number
          paid_from_id?: string
          receipt_path?: string | null
          is_petty_cash?: boolean
          vehicle_id?: string | null
          job_order_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          approved_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fiscal_periods: {
        Row: {
          id: string
          org_id: string
          fiscal_year_id: string
          name: string
          start_date: string
          end_date: string
          status: string
          closed_by: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          fiscal_year_id: string
          name: string
          start_date: string
          end_date: string
          status?: string
          closed_by?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          fiscal_year_id?: string
          name?: string
          start_date?: string
          end_date?: string
          status?: string
          closed_by?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fiscal_years: {
        Row: {
          id: string
          org_id: string
          name: string
          start_date: string
          end_date: string
          is_closed: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          start_date: string
          end_date: string
          is_closed?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          start_date?: string
          end_date?: string
          is_closed?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fuel_logs: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          vehicle_id: string
          driver_id: string | null
          job_id: string | null
          status: string
          litres: number
          unit_price: number
          amount: number | null
          station: string | null
          odometer_km: number | null
          receipt_path: string | null
          paid_from_id: string | null
          approved_by: string | null
          expense_id: string | null
          filled_on: string
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          vehicle_id: string
          driver_id?: string | null
          job_id?: string | null
          status?: string
          litres: number
          unit_price: number
          station?: string | null
          odometer_km?: number | null
          receipt_path?: string | null
          paid_from_id?: string | null
          approved_by?: string | null
          expense_id?: string | null
          filled_on?: string
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          vehicle_id?: string
          driver_id?: string | null
          job_id?: string | null
          status?: string
          litres?: number
          unit_price?: number
          station?: string | null
          odometer_km?: number | null
          receipt_path?: string | null
          paid_from_id?: string | null
          approved_by?: string | null
          expense_id?: string | null
          filled_on?: string
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      grn_lines: {
        Row: {
          id: string
          org_id: string
          grn_id: string
          line_no: number
          po_line_id: string | null
          product_id: string
          bin_id: string
          qty: number
          unit_cost: number
          landed_cost_per_unit: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          serials: string[]
          batch_no: string | null
          expiry_date: string | null
          billed_qty: number
        }
        Insert: {
          id?: string
          org_id: string
          grn_id: string
          line_no?: number
          po_line_id?: string | null
          product_id: string
          bin_id: string
          qty: number
          unit_cost: number
          landed_cost_per_unit?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          serials?: string[]
          batch_no?: string | null
          expiry_date?: string | null
          billed_qty?: number
        }
        Update: {
          id?: string
          org_id?: string
          grn_id?: string
          line_no?: number
          po_line_id?: string | null
          product_id?: string
          bin_id?: string
          qty?: number
          unit_cost?: number
          landed_cost_per_unit?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          serials?: string[]
          batch_no?: string | null
          expiry_date?: string | null
          billed_qty?: number
        }
        Relationships: []
      }
      grns: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          po_id: string | null
          vendor_id: string
          vendor_delivery_ref: string | null
          status: Database["public"]["Enums"]["doc_status"]
          total_value: number
          billed_value: number
          journal_id: string | null
          notes: string | null
          validated_at: string | null
          validated_by: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          po_id?: string | null
          vendor_id: string
          vendor_delivery_ref?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          total_value?: number
          billed_value?: number
          journal_id?: string | null
          notes?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          po_id?: string | null
          vendor_id?: string
          vendor_delivery_ref?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          total_value?: number
          billed_value?: number
          journal_id?: string | null
          notes?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      holidays: {
        Row: {
          id: string
          org_id: string
          holiday_date: string
          name: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          holiday_date: string
          name: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          holiday_date?: string
          name?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hubtel_transactions: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          client_reference: string
          kind: string
          invoice_id: string | null
          online_order_id: string | null
          payout_id: string | null
          customer_id: string | null
          phone: string | null
          network: string | null
          amount: number
          fees: number
          status: string
          hubtel_transaction_id: string | null
          checkout_url: string | null
          request: Json | null
          response: Json | null
          callback: Json | null
          callbacks_count: number
          status_checks: number
          last_checked_at: string | null
          receipt_id: string | null
          initiated_by: string | null
          error: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          client_reference: string
          kind: string
          invoice_id?: string | null
          online_order_id?: string | null
          payout_id?: string | null
          customer_id?: string | null
          phone?: string | null
          network?: string | null
          amount: number
          fees?: number
          status?: string
          hubtel_transaction_id?: string | null
          checkout_url?: string | null
          request?: Json | null
          response?: Json | null
          callback?: Json | null
          callbacks_count?: number
          status_checks?: number
          last_checked_at?: string | null
          receipt_id?: string | null
          initiated_by?: string | null
          error?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          client_reference?: string
          kind?: string
          invoice_id?: string | null
          online_order_id?: string | null
          payout_id?: string | null
          customer_id?: string | null
          phone?: string | null
          network?: string | null
          amount?: number
          fees?: number
          status?: string
          hubtel_transaction_id?: string | null
          checkout_url?: string | null
          request?: Json | null
          response?: Json | null
          callback?: Json | null
          callbacks_count?: number
          status_checks?: number
          last_checked_at?: string | null
          receipt_id?: string | null
          initiated_by?: string | null
          error?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      import_logs: {
        Row: {
          id: string
          org_id: string
          entity: string
          file_name: string | null
          dry_run: boolean
          total_rows: number
          inserted: number
          updated: number
          failed: number
          errors: Json
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          entity: string
          file_name?: string | null
          dry_run?: boolean
          total_rows?: number
          inserted?: number
          updated?: number
          failed?: number
          errors?: Json
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          entity?: string
          file_name?: string | null
          dry_run?: boolean
          total_rows?: number
          inserted?: number
          updated?: number
          failed?: number
          errors?: Json
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      issued_cheques: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          vendor_payment_id: string | null
          vendor_id: string | null
          payee: string
          cheque_no: string
          bank_account_id: string
          cheque_date: string
          amount: number
          status: Database["public"]["Enums"]["issued_cheque_status"]
          presented_on: string | null
          cleared_on: string | null
          returned_on: string | null
          return_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          vendor_payment_id?: string | null
          vendor_id?: string | null
          payee: string
          cheque_no: string
          bank_account_id: string
          cheque_date: string
          amount: number
          status?: Database["public"]["Enums"]["issued_cheque_status"]
          presented_on?: string | null
          cleared_on?: string | null
          returned_on?: string | null
          return_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          vendor_payment_id?: string | null
          vendor_id?: string | null
          payee?: string
          cheque_no?: string
          bank_account_id?: string
          cheque_date?: string
          amount?: number
          status?: Database["public"]["Enums"]["issued_cheque_status"]
          presented_on?: string | null
          cleared_on?: string | null
          returned_on?: string | null
          return_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      job_order_items: {
        Row: {
          id: string
          org_id: string
          job_id: string
          product_id: string | null
          description: string
          qty: number
        }
        Insert: {
          id?: string
          org_id: string
          job_id: string
          product_id?: string | null
          description: string
          qty?: number
        }
        Update: {
          id?: string
          org_id?: string
          job_id?: string
          product_id?: string | null
          description?: string
          qty?: number
        }
        Relationships: []
      }
      job_orders: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          job_type: Database["public"]["Enums"]["job_type"]
          requested_by: string | null
          driver_id: string | null
          vehicle_id: string | null
          origin: string | null
          destination: string | null
          origin_zone: string | null
          dest_zone: string | null
          distance_km: number | null
          customer_id: string | null
          contact_name: string | null
          contact_phone: string | null
          scheduled_at: string | null
          invoice_id: string | null
          transfer_id: string | null
          po_id: string | null
          grn_id: string | null
          online_order_id: string | null
          rate_card_id: string | null
          driver_amount: number | null
          amount_overridden: boolean
          override_reason: string | null
          customer_charge: number
          fuel_allocated_l: number | null
          instructions: string | null
          status: Database["public"]["Enums"]["job_status"]
          assigned_at: string | null
          accepted_at: string | null
          started_at: string | null
          delivered_at: string | null
          verified_at: string | null
          verified_by: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          job_type: Database["public"]["Enums"]["job_type"]
          requested_by?: string | null
          driver_id?: string | null
          vehicle_id?: string | null
          origin?: string | null
          destination?: string | null
          origin_zone?: string | null
          dest_zone?: string | null
          distance_km?: number | null
          customer_id?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          scheduled_at?: string | null
          invoice_id?: string | null
          transfer_id?: string | null
          po_id?: string | null
          grn_id?: string | null
          online_order_id?: string | null
          rate_card_id?: string | null
          driver_amount?: number | null
          amount_overridden?: boolean
          override_reason?: string | null
          customer_charge?: number
          fuel_allocated_l?: number | null
          instructions?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          assigned_at?: string | null
          accepted_at?: string | null
          started_at?: string | null
          delivered_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          job_type?: Database["public"]["Enums"]["job_type"]
          requested_by?: string | null
          driver_id?: string | null
          vehicle_id?: string | null
          origin?: string | null
          destination?: string | null
          origin_zone?: string | null
          dest_zone?: string | null
          distance_km?: number | null
          customer_id?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          scheduled_at?: string | null
          invoice_id?: string | null
          transfer_id?: string | null
          po_id?: string | null
          grn_id?: string | null
          online_order_id?: string | null
          rate_card_id?: string | null
          driver_amount?: number | null
          amount_overridden?: boolean
          override_reason?: string | null
          customer_charge?: number
          fuel_allocated_l?: number | null
          instructions?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          assigned_at?: string | null
          accepted_at?: string | null
          started_at?: string | null
          delivered_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      journal_lines: {
        Row: {
          id: string
          org_id: string
          journal_id: string
          line_no: number
          account_id: string
          branch_id: string
          debit: number
          credit: number
          customer_id: string | null
          vendor_id: string | null
          memo: string | null
          doc_date: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          journal_id: string
          line_no?: number
          account_id: string
          branch_id: string
          debit?: number
          credit?: number
          customer_id?: string | null
          vendor_id?: string | null
          memo?: string | null
          doc_date?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          journal_id?: string
          line_no?: number
          account_id?: string
          branch_id?: string
          debit?: number
          credit?: number
          customer_id?: string | null
          vendor_id?: string | null
          memo?: string | null
          doc_date?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      journals: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          period_id: string | null
          source_type: string
          source_id: string | null
          source_no: string | null
          memo: string | null
          status: Database["public"]["Enums"]["doc_status"]
          is_recurring_template: boolean
          auto_reverse_on: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          total_debit: number
          total_credit: number
          validated_at: string | null
          validated_by: string | null
          posted_at: string | null
          posted_by: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date: string
          period_id?: string | null
          source_type?: string
          source_id?: string | null
          source_no?: string | null
          memo?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          is_recurring_template?: boolean
          auto_reverse_on?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          total_debit?: number
          total_credit?: number
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          period_id?: string | null
          source_type?: string
          source_id?: string | null
          source_no?: string | null
          memo?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          is_recurring_template?: boolean
          auto_reverse_on?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          total_debit?: number
          total_credit?: number
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      landed_costs: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          grn_id: string
          cost_type: string
          description: string | null
          amount: number
          basis: string
          vendor_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          allocation: Json | null
          journal_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          grn_id: string
          cost_type: string
          description?: string | null
          amount: number
          basis?: string
          vendor_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          allocation?: Json | null
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          grn_id?: string
          cost_type?: string
          description?: string | null
          amount?: number
          basis?: string
          vendor_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          allocation?: Json | null
          journal_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      leave_requests: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          employee_id: string
          leave_type: string
          from_date: string
          to_date: string
          days: number
          reason: string | null
          status: string
          decided_by: string | null
          decided_at: string | null
          decision_note: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          employee_id: string
          leave_type: string
          from_date: string
          to_date: string
          days: number
          reason?: string | null
          status?: string
          decided_by?: string | null
          decided_at?: string | null
          decision_note?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          employee_id?: string
          leave_type?: string
          from_date?: string
          to_date?: string
          days?: number
          reason?: string | null
          status?: string
          decided_by?: string | null
          decided_at?: string | null
          decision_note?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      login_history: {
        Row: {
          id: number
          org_id: string | null
          user_id: string
          at: string
          ip: string | null
          user_agent: string | null
          success: boolean
          method: string | null
        }
        Insert: {
          id?: number
          org_id?: string | null
          user_id: string
          at?: string
          ip?: string | null
          user_agent?: string | null
          success?: boolean
          method?: string | null
        }
        Update: {
          id?: number
          org_id?: string | null
          user_id?: string
          at?: string
          ip?: string | null
          user_agent?: string | null
          success?: boolean
          method?: string | null
        }
        Relationships: []
      }
      maintenance_schedules: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          vehicle_id: string
          name: string
          interval_km: number | null
          interval_months: number | null
          last_service_km: number | null
          last_service_on: string | null
          next_due_km: number | null
          next_due_on: string | null
          last_alerted_on: string | null
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          vehicle_id: string
          name: string
          interval_km?: number | null
          interval_months?: number | null
          last_service_km?: number | null
          last_service_on?: string | null
          next_due_on?: string | null
          last_alerted_on?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          vehicle_id?: string
          name?: string
          interval_km?: number | null
          interval_months?: number | null
          last_service_km?: number | null
          last_service_on?: string | null
          next_due_on?: string | null
          last_alerted_on?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notification_prefs: {
        Row: {
          user_id: string
          org_id: string
          event: string
          in_app: boolean
          email: boolean
          sms: boolean
        }
        Insert: {
          user_id: string
          org_id: string
          event: string
          in_app?: boolean
          email?: boolean
          sms?: boolean
        }
        Update: {
          user_id?: string
          org_id?: string
          event?: string
          in_app?: boolean
          email?: boolean
          sms?: boolean
        }
        Relationships: []
      }
      notifications: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          user_id: string
          event: string
          title: string
          body: string | null
          link: string | null
          read_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          user_id: string
          event: string
          title: string
          body?: string | null
          link?: string | null
          read_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          user_id?: string
          event?: string
          title?: string
          body?: string | null
          link?: string | null
          read_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      number_sequences: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          doc_type: string
          prefix: string
          include_year: boolean
          padding: number
          year: number | null
          next_no: number
          reset_yearly: boolean
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          doc_type: string
          prefix: string
          include_year?: boolean
          padding?: number
          year?: number | null
          next_no?: number
          reset_yearly?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          doc_type?: string
          prefix?: string
          include_year?: boolean
          padding?: number
          year?: number | null
          next_no?: number
          reset_yearly?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      online_order_lines: {
        Row: {
          id: string
          org_id: string
          order_id: string
          line_no: number
          product_id: string
          qty: number
          unit_price: number
          price_includes_tax: boolean
          reserved_bin_id: string | null
          reserved_qty: number
        }
        Insert: {
          id?: string
          org_id: string
          order_id: string
          line_no: number
          product_id: string
          qty: number
          unit_price: number
          price_includes_tax?: boolean
          reserved_bin_id?: string | null
          reserved_qty?: number
        }
        Update: {
          id?: string
          org_id?: string
          order_id?: string
          line_no?: number
          product_id?: string
          qty?: number
          unit_price?: number
          price_includes_tax?: boolean
          reserved_bin_id?: string | null
          reserved_qty?: number
        }
        Relationships: []
      }
      online_orders: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          customer_id: string
          contact_name: string | null
          contact_phone: string | null
          fulfilment: string
          delivery_address: string | null
          delivery_gps: string | null
          pay_method: string
          status: Database["public"]["Enums"]["online_order_status"]
          subtotal: number
          tax_total: number
          delivery_charge: number
          grand_total: number
          paid_amount: number
          invoice_id: string | null
          job_order_id: string | null
          notes: string | null
          cancel_reason: string | null
          status_history: Json
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          customer_id: string
          contact_name?: string | null
          contact_phone?: string | null
          fulfilment?: string
          delivery_address?: string | null
          delivery_gps?: string | null
          pay_method?: string
          status?: Database["public"]["Enums"]["online_order_status"]
          subtotal?: number
          tax_total?: number
          delivery_charge?: number
          grand_total?: number
          paid_amount?: number
          invoice_id?: string | null
          job_order_id?: string | null
          notes?: string | null
          cancel_reason?: string | null
          status_history?: Json
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          customer_id?: string
          contact_name?: string | null
          contact_phone?: string | null
          fulfilment?: string
          delivery_address?: string | null
          delivery_gps?: string | null
          pay_method?: string
          status?: Database["public"]["Enums"]["online_order_status"]
          subtotal?: number
          tax_total?: number
          delivery_charge?: number
          grand_total?: number
          paid_amount?: number
          invoice_id?: string | null
          job_order_id?: string | null
          notes?: string | null
          cancel_reason?: string | null
          status_history?: Json
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      organizations: {
        Row: {
          id: string
          legal_name: string
          trading_name: string | null
          tin: string | null
          vat_number: string | null
          registered_address: string | null
          phone: string | null
          email: string | null
          website: string | null
          logo_light_path: string | null
          logo_dark_path: string | null
          favicon_path: string | null
          base_currency: string
          timezone: string
          date_format: string
          bank_details: string | null
          momo_details: string | null
          onboarding_completed: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          legal_name: string
          trading_name?: string | null
          tin?: string | null
          vat_number?: string | null
          registered_address?: string | null
          phone?: string | null
          email?: string | null
          website?: string | null
          logo_light_path?: string | null
          logo_dark_path?: string | null
          favicon_path?: string | null
          base_currency?: string
          timezone?: string
          date_format?: string
          bank_details?: string | null
          momo_details?: string | null
          onboarding_completed?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          legal_name?: string
          trading_name?: string | null
          tin?: string | null
          vat_number?: string | null
          registered_address?: string | null
          phone?: string | null
          email?: string | null
          website?: string | null
          logo_light_path?: string | null
          logo_dark_path?: string | null
          favicon_path?: string | null
          base_currency?: string
          timezone?: string
          date_format?: string
          bank_details?: string | null
          momo_details?: string | null
          onboarding_completed?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      otp_requests: {
        Row: {
          id: string
          org_id: string | null
          phone: string
          purpose: string
          code_hash: string
          expires_at: string
          attempts: number
          max_attempts: number
          locked: boolean
          consumed_at: string | null
          ip: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id?: string | null
          phone: string
          purpose?: string
          code_hash: string
          expires_at: string
          attempts?: number
          max_attempts?: number
          locked?: boolean
          consumed_at?: string | null
          ip?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string | null
          phone?: string
          purpose?: string
          code_hash?: string
          expires_at?: string
          attempts?: number
          max_attempts?: number
          locked?: boolean
          consumed_at?: string | null
          ip?: string | null
          created_at?: string
        }
        Relationships: []
      }
      payment_terms: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          days: number
          is_cash: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          days?: number
          is_cash?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          days?: number
          is_cash?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      permissions: {
        Row: {
          code: string
          module: string
          description: string
          is_sensitive: boolean
        }
        Insert: {
          code: string
          module: string
          description: string
          is_sensitive?: boolean
        }
        Update: {
          code?: string
          module?: string
          description?: string
          is_sensitive?: boolean
        }
        Relationships: []
      }
      portal_identities: {
        Row: {
          user_id: string
          org_id: string
          kind: Database["public"]["Enums"]["portal_kind"]
          phone: string
          customer_id: string | null
          contact_id: string | null
          driver_id: string | null
          employee_id: string | null
          created_at: string
        }
        Insert: {
          user_id: string
          org_id: string
          kind: Database["public"]["Enums"]["portal_kind"]
          phone: string
          customer_id?: string | null
          contact_id?: string | null
          driver_id?: string | null
          employee_id?: string | null
          created_at?: string
        }
        Update: {
          user_id?: string
          org_id?: string
          kind?: Database["public"]["Enums"]["portal_kind"]
          phone?: string
          customer_id?: string | null
          contact_id?: string | null
          driver_id?: string | null
          employee_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      posting_rules: {
        Row: {
          id: string
          org_id: string
          role: string
          account_id: string
          description: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          role: string
          account_id: string
          description?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          role?: string
          account_id?: string
          description?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      price_history: {
        Row: {
          id: number
          org_id: string
          product_id: string
          price_tier_id: string
          old_price: number | null
          new_price: number
          cost_basis: number | null
          reason: string | null
          effective_from: string
          changed_by: string | null
        }
        Insert: {
          id?: number
          org_id: string
          product_id: string
          price_tier_id: string
          old_price?: number | null
          new_price: number
          cost_basis?: number | null
          reason?: string | null
          effective_from?: string
          changed_by?: string | null
        }
        Update: {
          id?: number
          org_id?: string
          product_id?: string
          price_tier_id?: string
          old_price?: number | null
          new_price?: number
          cost_basis?: number | null
          reason?: string | null
          effective_from?: string
          changed_by?: string | null
        }
        Relationships: []
      }
      price_recalc_queue: {
        Row: {
          id: string
          org_id: string
          product_id: string
          price_tier_id: string
          current_price: number | null
          proposed_price: number
          cost_basis: number
          status: Database["public"]["Enums"]["approval_status"]
          created_at: string
          decided_by: string | null
          decided_at: string | null
        }
        Insert: {
          id?: string
          org_id: string
          product_id: string
          price_tier_id: string
          current_price?: number | null
          proposed_price: number
          cost_basis: number
          status?: Database["public"]["Enums"]["approval_status"]
          created_at?: string
          decided_by?: string | null
          decided_at?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          product_id?: string
          price_tier_id?: string
          current_price?: number | null
          proposed_price?: number
          cost_basis?: number
          status?: Database["public"]["Enums"]["approval_status"]
          created_at?: string
          decided_by?: string | null
          decided_at?: string | null
        }
        Relationships: []
      }
      price_rules: {
        Row: {
          id: string
          org_id: string
          price_tier_id: string
          category_id: string | null
          product_id: string | null
          method: Database["public"]["Enums"]["price_method"]
          value: number
          rounding: Database["public"]["Enums"]["rounding_rule"] | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          price_tier_id: string
          category_id?: string | null
          product_id?: string | null
          method: Database["public"]["Enums"]["price_method"]
          value?: number
          rounding?: Database["public"]["Enums"]["rounding_rule"] | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          price_tier_id?: string
          category_id?: string | null
          product_id?: string | null
          method?: Database["public"]["Enums"]["price_method"]
          value?: number
          rounding?: Database["public"]["Enums"]["rounding_rule"] | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      price_tiers: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          method: Database["public"]["Enums"]["price_method"]
          value: number
          rounding: Database["public"]["Enums"]["rounding_rule"]
          tax_inclusive: boolean
          sort_order: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          method?: Database["public"]["Enums"]["price_method"]
          value?: number
          rounding?: Database["public"]["Enums"]["rounding_rule"]
          tax_inclusive?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          method?: Database["public"]["Enums"]["price_method"]
          value?: number
          rounding?: Database["public"]["Enums"]["rounding_rule"]
          tax_inclusive?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_barcodes: {
        Row: {
          id: string
          org_id: string
          product_id: string
          barcode: string
          unit_id: string | null
          pack_qty: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          product_id: string
          barcode: string
          unit_id?: string | null
          pack_qty?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          product_id?: string
          barcode?: string
          unit_id?: string | null
          pack_qty?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          parent_id: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          parent_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          parent_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_images: {
        Row: {
          id: string
          org_id: string
          product_id: string
          path: string
          thumb_path: string | null
          is_primary: boolean
          sort_order: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          product_id: string
          path: string
          thumb_path?: string | null
          is_primary?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          product_id?: string
          path?: string
          thumb_path?: string | null
          is_primary?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_prices: {
        Row: {
          id: string
          org_id: string
          product_id: string
          price_tier_id: string
          price: number
          is_manual: boolean
          computed_from_cost: number | null
          effective_from: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          product_id: string
          price_tier_id: string
          price: number
          is_manual?: boolean
          computed_from_cost?: number | null
          effective_from?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          product_id?: string
          price_tier_id?: string
          price?: number
          is_manual?: boolean
          computed_from_cost?: number | null
          effective_from?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_reorder_levels: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          product_id: string
          reorder_level: number
          reorder_qty: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          product_id: string
          reorder_level?: number
          reorder_qty?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          product_id?: string
          reorder_level?: number
          reorder_qty?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      product_units: {
        Row: {
          id: string
          org_id: string
          product_id: string
          unit_id: string
          factor: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          product_id: string
          unit_id: string
          factor: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          product_id?: string
          unit_id?: string
          factor?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      products: {
        Row: {
          id: string
          org_id: string
          sku: string
          name: string
          description: string | null
          category_id: string | null
          brand: string | null
          unit_id: string | null
          tax_class: Database["public"]["Enums"]["tax_class"]
          is_serial_tracked: boolean
          is_batch_tracked: boolean
          is_service: boolean
          avg_cost: number
          last_cost: number | null
          default_reorder_level: number
          default_reorder_qty: number
          primary_image_path: string | null
          thumb_path: string | null
          is_active: boolean
          show_in_store: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          sku: string
          name: string
          description?: string | null
          category_id?: string | null
          brand?: string | null
          unit_id?: string | null
          tax_class?: Database["public"]["Enums"]["tax_class"]
          is_serial_tracked?: boolean
          is_batch_tracked?: boolean
          is_service?: boolean
          avg_cost?: number
          last_cost?: number | null
          default_reorder_level?: number
          default_reorder_qty?: number
          primary_image_path?: string | null
          thumb_path?: string | null
          is_active?: boolean
          show_in_store?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          sku?: string
          name?: string
          description?: string | null
          category_id?: string | null
          brand?: string | null
          unit_id?: string | null
          tax_class?: Database["public"]["Enums"]["tax_class"]
          is_serial_tracked?: boolean
          is_batch_tracked?: boolean
          is_service?: boolean
          avg_cost?: number
          last_cost?: number | null
          default_reorder_level?: number
          default_reorder_qty?: number
          primary_image_path?: string | null
          thumb_path?: string | null
          is_active?: boolean
          show_in_store?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      profile_change_requests: {
        Row: {
          id: string
          org_id: string
          customer_id: string
          contact_id: string | null
          changes: Json
          status: string
          decided_by: string | null
          decided_at: string | null
          note: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          customer_id: string
          contact_id?: string | null
          changes: Json
          status?: string
          decided_by?: string | null
          decided_at?: string | null
          note?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          customer_id?: string
          contact_id?: string | null
          changes?: Json
          status?: string
          decided_by?: string | null
          decided_at?: string | null
          note?: string | null
          created_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          org_id: string
          full_name: string
          email: string | null
          phone: string | null
          employee_id: string | null
          default_branch_id: string | null
          selected_branch_id: string | null
          max_discount_pct: number
          pin_hash: string | null
          must_change_password: boolean
          print_format: string
          ui_prefs: Json
          is_active: boolean
          last_login_at: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id: string
          org_id: string
          full_name: string
          email?: string | null
          phone?: string | null
          employee_id?: string | null
          default_branch_id?: string | null
          selected_branch_id?: string | null
          max_discount_pct?: number
          pin_hash?: string | null
          must_change_password?: boolean
          print_format?: string
          ui_prefs?: Json
          is_active?: boolean
          last_login_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          full_name?: string
          email?: string | null
          phone?: string | null
          employee_id?: string | null
          default_branch_id?: string | null
          selected_branch_id?: string | null
          max_discount_pct?: number
          pin_hash?: string | null
          must_change_password?: boolean
          print_format?: string
          ui_prefs?: Json
          is_active?: boolean
          last_login_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      proforma_lines: {
        Row: {
          id: string
          org_id: string
          proforma_id: string
          line_no: number
          product_id: string | null
          description: string | null
          qty: number
          unit_price: number
          price_includes_tax: boolean
          line_discount: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          net_amount: number
          discount_alloc: number
          taxable: number
        }
        Insert: {
          id?: string
          org_id: string
          proforma_id: string
          line_no: number
          product_id?: string | null
          description?: string | null
          qty: number
          unit_price: number
          price_includes_tax?: boolean
          line_discount?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          net_amount?: number
          discount_alloc?: number
          taxable?: number
        }
        Update: {
          id?: string
          org_id?: string
          proforma_id?: string
          line_no?: number
          product_id?: string | null
          description?: string | null
          qty?: number
          unit_price?: number
          price_includes_tax?: boolean
          line_discount?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          net_amount?: number
          discount_alloc?: number
          taxable?: number
        }
        Relationships: []
      }
      proformas: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          valid_until: string | null
          customer_id: string
          contact_id: string | null
          price_tier_id: string | null
          sales_rep_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          response: string
          responded_at: string | null
          response_note: string | null
          converted_invoice_id: string | null
          converted_at: string | null
          crm_lead_id: string | null
          notes: string | null
          terms: string | null
          subtotal: number
          line_discount_total: number
          invoice_discount: number
          taxable_total: number
          tax_total: number
          grand_total: number
          taxes: Json
          public_token: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          valid_until?: string | null
          customer_id: string
          contact_id?: string | null
          price_tier_id?: string | null
          sales_rep_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          response?: string
          responded_at?: string | null
          response_note?: string | null
          converted_invoice_id?: string | null
          converted_at?: string | null
          crm_lead_id?: string | null
          notes?: string | null
          terms?: string | null
          subtotal?: number
          line_discount_total?: number
          invoice_discount?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          taxes?: Json
          public_token?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          valid_until?: string | null
          customer_id?: string
          contact_id?: string | null
          price_tier_id?: string | null
          sales_rep_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          response?: string
          responded_at?: string | null
          response_note?: string | null
          converted_invoice_id?: string | null
          converted_at?: string | null
          crm_lead_id?: string | null
          notes?: string | null
          terms?: string | null
          subtotal?: number
          line_discount_total?: number
          invoice_discount?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          taxes?: Json
          public_token?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      promotions: {
        Row: {
          id: string
          org_id: string
          name: string
          price_tier_id: string | null
          category_id: string | null
          product_id: string | null
          discount_pct: number | null
          fixed_price: number | null
          starts_at: string
          ends_at: string
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          price_tier_id?: string | null
          category_id?: string | null
          product_id?: string | null
          discount_pct?: number | null
          fixed_price?: number | null
          starts_at: string
          ends_at: string
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          price_tier_id?: string | null
          category_id?: string | null
          product_id?: string | null
          discount_pct?: number | null
          fixed_price?: number | null
          starts_at?: string
          ends_at?: string
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      proof_of_delivery: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          job_id: string
          recipient_name: string
          recipient_phone: string | null
          signature_path: string | null
          photo_paths: string[]
          gps_lat: number | null
          gps_lng: number | null
          captured_at: string
          notes: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          job_id: string
          recipient_name: string
          recipient_phone?: string | null
          signature_path?: string | null
          photo_paths?: string[]
          gps_lat?: number | null
          gps_lng?: number | null
          captured_at?: string
          notes?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          job_id?: string
          recipient_name?: string
          recipient_phone?: string | null
          signature_path?: string | null
          photo_paths?: string[]
          gps_lat?: number | null
          gps_lng?: number | null
          captured_at?: string
          notes?: string | null
        }
        Relationships: []
      }
      purchase_order_lines: {
        Row: {
          id: string
          org_id: string
          po_id: string
          line_no: number
          product_id: string
          description: string | null
          qty: number
          unit_cost: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          received_qty: number
          billed_qty: number
          line_total: number | null
        }
        Insert: {
          id?: string
          org_id: string
          po_id: string
          line_no?: number
          product_id: string
          description?: string | null
          qty: number
          unit_cost: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          received_qty?: number
          billed_qty?: number
        }
        Update: {
          id?: string
          org_id?: string
          po_id?: string
          line_no?: number
          product_id?: string
          description?: string | null
          qty?: number
          unit_cost?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          received_qty?: number
          billed_qty?: number
        }
        Relationships: []
      }
      purchase_orders: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          vendor_id: string
          delivery_bin_id: string | null
          expected_date: string | null
          status: Database["public"]["Enums"]["po_status"]
          terms: string | null
          notes: string | null
          requisition_id: string | null
          subtotal: number
          tax_total: number
          grand_total: number
          approved_by: string | null
          approved_at: string | null
          sent_at: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          vendor_id: string
          delivery_bin_id?: string | null
          expected_date?: string | null
          status?: Database["public"]["Enums"]["po_status"]
          terms?: string | null
          notes?: string | null
          requisition_id?: string | null
          subtotal?: number
          tax_total?: number
          grand_total?: number
          approved_by?: string | null
          approved_at?: string | null
          sent_at?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          vendor_id?: string
          delivery_bin_id?: string | null
          expected_date?: string | null
          status?: Database["public"]["Enums"]["po_status"]
          terms?: string | null
          notes?: string | null
          requisition_id?: string | null
          subtotal?: number
          tax_total?: number
          grand_total?: number
          approved_by?: string | null
          approved_at?: string | null
          sent_at?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      purchase_requisition_lines: {
        Row: {
          id: string
          org_id: string
          requisition_id: string
          product_id: string
          qty: number
          preferred_vendor_id: string | null
          notes: string | null
        }
        Insert: {
          id?: string
          org_id: string
          requisition_id: string
          product_id: string
          qty: number
          preferred_vendor_id?: string | null
          notes?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          requisition_id?: string
          product_id?: string
          qty?: number
          preferred_vendor_id?: string | null
          notes?: string | null
        }
        Relationships: []
      }
      purchase_requisitions: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          needed_by: string | null
          status: Database["public"]["Enums"]["doc_status"]
          notes: string | null
          approved_by: string | null
          approved_at: string | null
          po_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          needed_by?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          notes?: string | null
          approved_by?: string | null
          approved_at?: string | null
          po_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          needed_by?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          notes?: string | null
          approved_by?: string | null
          approved_at?: string | null
          po_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      rate_cards: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          name: string
          job_type: Database["public"]["Enums"]["job_type"] | null
          origin_zone: string | null
          dest_zone: string | null
          min_km: number | null
          max_km: number | null
          vehicle_type: string | null
          driver_amount: number
          customer_charge: number
          effective_from: string
          effective_to: string | null
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          name: string
          job_type?: Database["public"]["Enums"]["job_type"] | null
          origin_zone?: string | null
          dest_zone?: string | null
          min_km?: number | null
          max_km?: number | null
          vehicle_type?: string | null
          driver_amount: number
          customer_charge?: number
          effective_from?: string
          effective_to?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          name?: string
          job_type?: Database["public"]["Enums"]["job_type"] | null
          origin_zone?: string | null
          dest_zone?: string | null
          min_km?: number | null
          max_km?: number | null
          vehicle_type?: string | null
          driver_amount?: number
          customer_charge?: number
          effective_from?: string
          effective_to?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      receipt_allocations: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          receipt_id: string | null
          credit_note_id: string | null
          is_advance_application: boolean
          invoice_id: string
          amount: number
          allocated_on: string
          journal_id: string | null
          is_reversed: boolean
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          receipt_id?: string | null
          credit_note_id?: string | null
          is_advance_application?: boolean
          invoice_id: string
          amount: number
          allocated_on?: string
          journal_id?: string | null
          is_reversed?: boolean
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          receipt_id?: string | null
          credit_note_id?: string | null
          is_advance_application?: boolean
          invoice_id?: string
          amount?: number
          allocated_on?: string
          journal_id?: string | null
          is_reversed?: boolean
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      receipts: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          customer_id: string
          receipt_type: string
          method: Database["public"]["Enums"]["payment_method"]
          reference: string | null
          amount: number
          deposit_account_id: string | null
          gl_account_id: string | null
          till_session_id: string | null
          cheque_id: string | null
          hubtel_transaction_id: string | null
          online_order_id: string | null
          planned_allocations: Json
          notes: string | null
          status: Database["public"]["Enums"]["doc_status"]
          journal_id: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          reversal_reason: string | null
          sms_sent_at: string | null
          posted_at: string | null
          posted_by: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          customer_id: string
          receipt_type?: string
          method: Database["public"]["Enums"]["payment_method"]
          reference?: string | null
          amount: number
          deposit_account_id?: string | null
          gl_account_id?: string | null
          till_session_id?: string | null
          cheque_id?: string | null
          hubtel_transaction_id?: string | null
          online_order_id?: string | null
          planned_allocations?: Json
          notes?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          reversal_reason?: string | null
          sms_sent_at?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          customer_id?: string
          receipt_type?: string
          method?: Database["public"]["Enums"]["payment_method"]
          reference?: string | null
          amount?: number
          deposit_account_id?: string | null
          gl_account_id?: string | null
          till_session_id?: string | null
          cheque_id?: string | null
          hubtel_transaction_id?: string | null
          online_order_id?: string | null
          planned_allocations?: Json
          notes?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          reversal_reason?: string | null
          sms_sent_at?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reconciliations: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          bank_account_id: string
          statement_id: string | null
          as_of: string
          statement_balance: number
          book_balance: number
          uncleared_receipts: number
          uncleared_payments: number
          difference: number
          completed_by: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          bank_account_id: string
          statement_id?: string | null
          as_of: string
          statement_balance: number
          book_balance: number
          uncleared_receipts?: number
          uncleared_payments?: number
          difference: number
          completed_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          bank_account_id?: string
          statement_id?: string | null
          as_of?: string
          statement_balance?: number
          book_balance?: number
          uncleared_receipts?: number
          uncleared_payments?: number
          difference?: number
          completed_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      recurring_journals: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          name: string
          frequency: string
          next_run_on: string
          end_on: string | null
          memo: string | null
          lines: Json
          auto_reverse: boolean
          is_active: boolean
          last_run_on: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          name: string
          frequency: string
          next_run_on: string
          end_on?: string | null
          memo?: string | null
          lines: Json
          auto_reverse?: boolean
          is_active?: boolean
          last_run_on?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          name?: string
          frequency?: string
          next_run_on?: string
          end_on?: string | null
          memo?: string | null
          lines?: Json
          auto_reverse?: boolean
          is_active?: boolean
          last_run_on?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          role_id: string
          permission_code: string
          org_id: string
        }
        Insert: {
          role_id: string
          permission_code: string
          org_id: string
        }
        Update: {
          role_id?: string
          permission_code?: string
          org_id?: string
        }
        Relationships: []
      }
      roles: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          description: string | null
          is_system: boolean
          portal_only: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          description?: string | null
          is_system?: boolean
          portal_only?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          description?: string | null
          is_system?: boolean
          portal_only?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sales_invoice_line_serials: {
        Row: {
          id: string
          org_id: string
          line_id: string
          serial_no: string
        }
        Insert: {
          id?: string
          org_id: string
          line_id: string
          serial_no: string
        }
        Update: {
          id?: string
          org_id?: string
          line_id?: string
          serial_no?: string
        }
        Relationships: []
      }
      sales_invoice_lines: {
        Row: {
          id: string
          org_id: string
          invoice_id: string
          line_no: number
          product_id: string | null
          description: string | null
          bin_id: string | null
          qty: number
          unit_price: number
          tier_price: number | null
          price_overridden: boolean
          price_includes_tax: boolean
          line_discount: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          net_amount: number
          discount_alloc: number
          taxable: number
          unit_cost: number | null
          serial_warning: boolean
        }
        Insert: {
          id?: string
          org_id: string
          invoice_id: string
          line_no: number
          product_id?: string | null
          description?: string | null
          bin_id?: string | null
          qty: number
          unit_price: number
          tier_price?: number | null
          price_overridden?: boolean
          price_includes_tax?: boolean
          line_discount?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          net_amount?: number
          discount_alloc?: number
          taxable?: number
          unit_cost?: number | null
          serial_warning?: boolean
        }
        Update: {
          id?: string
          org_id?: string
          invoice_id?: string
          line_no?: number
          product_id?: string | null
          description?: string | null
          bin_id?: string | null
          qty?: number
          unit_price?: number
          tier_price?: number | null
          price_overridden?: boolean
          price_includes_tax?: boolean
          line_discount?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
          net_amount?: number
          discount_alloc?: number
          taxable?: number
          unit_cost?: number | null
          serial_warning?: boolean
        }
        Relationships: []
      }
      sales_invoice_taxes: {
        Row: {
          id: string
          org_id: string
          invoice_id: string
          code: string
          name: string
          rate: number
          taxable: number
          amount: number
          account_id: string | null
        }
        Insert: {
          id?: string
          org_id: string
          invoice_id: string
          code: string
          name: string
          rate: number
          taxable: number
          amount: number
          account_id?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          invoice_id?: string
          code?: string
          name?: string
          rate?: number
          taxable?: number
          amount?: number
          account_id?: string | null
        }
        Relationships: []
      }
      sales_invoices: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          due_date: string | null
          customer_id: string
          contact_id: string | null
          price_tier_id: string | null
          payment_terms_id: string | null
          terms_days: number
          sales_rep_id: string | null
          is_tax_exempt: boolean
          exemption_cert_no: string | null
          seller_tin: string | null
          buyer_tin: string | null
          proforma_id: string | null
          online_order_id: string | null
          till_session_id: string | null
          is_pos: boolean
          offline_ref: string | null
          status: Database["public"]["Enums"]["doc_status"]
          subtotal: number
          line_discount_total: number
          invoice_discount: number
          taxable_total: number
          tax_total: number
          grand_total: number
          cogs_total: number
          notes: string | null
          terms: string | null
          journal_id: string | null
          public_token: string | null
          voided_at: string | null
          void_reason: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          print_count: number
          sms_sent_at: string | null
          einvoice_status: string | null
          einvoice_ref: string | null
          validated_at: string | null
          validated_by: string | null
          posted_at: string | null
          posted_by: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          due_date?: string | null
          customer_id: string
          contact_id?: string | null
          price_tier_id?: string | null
          payment_terms_id?: string | null
          terms_days?: number
          sales_rep_id?: string | null
          is_tax_exempt?: boolean
          exemption_cert_no?: string | null
          seller_tin?: string | null
          buyer_tin?: string | null
          proforma_id?: string | null
          online_order_id?: string | null
          till_session_id?: string | null
          is_pos?: boolean
          offline_ref?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          line_discount_total?: number
          invoice_discount?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          cogs_total?: number
          notes?: string | null
          terms?: string | null
          journal_id?: string | null
          public_token?: string | null
          voided_at?: string | null
          void_reason?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          print_count?: number
          sms_sent_at?: string | null
          einvoice_status?: string | null
          einvoice_ref?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          due_date?: string | null
          customer_id?: string
          contact_id?: string | null
          price_tier_id?: string | null
          payment_terms_id?: string | null
          terms_days?: number
          sales_rep_id?: string | null
          is_tax_exempt?: boolean
          exemption_cert_no?: string | null
          seller_tin?: string | null
          buyer_tin?: string | null
          proforma_id?: string | null
          online_order_id?: string | null
          till_session_id?: string | null
          is_pos?: boolean
          offline_ref?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          line_discount_total?: number
          invoice_discount?: number
          taxable_total?: number
          tax_total?: number
          grand_total?: number
          cogs_total?: number
          notes?: string | null
          terms?: string | null
          journal_id?: string | null
          public_token?: string | null
          voided_at?: string | null
          void_reason?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          print_count?: number
          sms_sent_at?: string | null
          einvoice_status?: string | null
          einvoice_ref?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      serial_register: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          product_id: string
          serial_no: string
          status: string
          invoice_id: string | null
          invoice_line_id: string | null
          customer_id: string | null
          sold_on: string | null
          grn_id: string | null
          warranty_until: string | null
          duplicate_warning: boolean
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          product_id: string
          serial_no: string
          status?: string
          invoice_id?: string | null
          invoice_line_id?: string | null
          customer_id?: string | null
          sold_on?: string | null
          grn_id?: string | null
          warranty_until?: string | null
          duplicate_warning?: boolean
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          product_id?: string
          serial_no?: string
          status?: string
          invoice_id?: string | null
          invoice_line_id?: string | null
          customer_id?: string | null
          sold_on?: string | null
          grn_id?: string | null
          warranty_until?: string | null
          duplicate_warning?: boolean
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      settings: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          key: string
          value: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          key: string
          value: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          key?: string
          value?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      shifts: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          name: string
          start_time: string
          end_time: string
          grace_minutes: number
          work_days: number[]
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          name: string
          start_time: string
          end_time: string
          grace_minutes?: number
          work_days?: number[]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          name?: string
          start_time?: string
          end_time?: string
          grace_minutes?: number
          work_days?: number[]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sms_campaigns: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          name: string
          body: string
          segment: Json
          scheduled_at: string | null
          status: string
          recipients_count: number
          estimated_segments: number
          estimated_cost: number
          sent_count: number
          failed_count: number
          delivered_count: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          name: string
          body: string
          segment?: Json
          scheduled_at?: string | null
          status?: string
          recipients_count?: number
          estimated_segments?: number
          estimated_cost?: number
          sent_count?: number
          failed_count?: number
          delivered_count?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          name?: string
          body?: string
          segment?: Json
          scheduled_at?: string | null
          status?: string
          recipients_count?: number
          estimated_segments?: number
          estimated_cost?: number
          sent_count?: number
          failed_count?: number
          delivered_count?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sms_log: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          queue_id: string | null
          event: string
          recipient: string
          message: string
          segments: number
          cost: number
          provider: string
          provider_id: string | null
          status: Database["public"]["Enums"]["sms_status"]
          delivery_report: Json | null
          retries: number
          error: string | null
          related_type: string | null
          related_id: string | null
          customer_id: string | null
          campaign_id: string | null
          sent_at: string
          delivered_at: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          queue_id?: string | null
          event: string
          recipient: string
          message: string
          segments: number
          cost?: number
          provider?: string
          provider_id?: string | null
          status: Database["public"]["Enums"]["sms_status"]
          delivery_report?: Json | null
          retries?: number
          error?: string | null
          related_type?: string | null
          related_id?: string | null
          customer_id?: string | null
          campaign_id?: string | null
          sent_at?: string
          delivered_at?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          queue_id?: string | null
          event?: string
          recipient?: string
          message?: string
          segments?: number
          cost?: number
          provider?: string
          provider_id?: string | null
          status?: Database["public"]["Enums"]["sms_status"]
          delivery_report?: Json | null
          retries?: number
          error?: string | null
          related_type?: string | null
          related_id?: string | null
          customer_id?: string | null
          campaign_id?: string | null
          sent_at?: string
          delivered_at?: string | null
        }
        Relationships: []
      }
      sms_optouts: {
        Row: {
          phone: string
          org_id: string
          opted_out_at: string
          source: string
        }
        Insert: {
          phone: string
          org_id: string
          opted_out_at?: string
          source?: string
        }
        Update: {
          phone?: string
          org_id?: string
          opted_out_at?: string
          source?: string
        }
        Relationships: []
      }
      sms_queue: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          event: string
          to_phone: string
          message: string
          segments: number
          encoding: string
          is_marketing: boolean
          status: Database["public"]["Enums"]["sms_status"]
          attempts: number
          next_attempt_at: string
          locked_at: string | null
          related_type: string | null
          related_id: string | null
          customer_id: string | null
          campaign_id: string | null
          provider_id: string | null
          error: string | null
          created_at: string
          created_by: string | null
          sent_at: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          event: string
          to_phone: string
          message: string
          segments: number
          encoding: string
          is_marketing?: boolean
          status?: Database["public"]["Enums"]["sms_status"]
          attempts?: number
          next_attempt_at?: string
          locked_at?: string | null
          related_type?: string | null
          related_id?: string | null
          customer_id?: string | null
          campaign_id?: string | null
          provider_id?: string | null
          error?: string | null
          created_at?: string
          created_by?: string | null
          sent_at?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          event?: string
          to_phone?: string
          message?: string
          segments?: number
          encoding?: string
          is_marketing?: boolean
          status?: Database["public"]["Enums"]["sms_status"]
          attempts?: number
          next_attempt_at?: string
          locked_at?: string | null
          related_type?: string | null
          related_id?: string | null
          customer_id?: string | null
          campaign_id?: string | null
          provider_id?: string | null
          error?: string | null
          created_at?: string
          created_by?: string | null
          sent_at?: string | null
        }
        Relationships: []
      }
      sms_templates: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          event: string
          name: string
          body: string
          is_marketing: boolean
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          event: string
          name: string
          body: string
          is_marketing?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          event?: string
          name?: string
          body?: string
          is_marketing?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stock_balances: {
        Row: {
          org_id: string
          branch_id: string
          product_id: string
          bin_id: string
          qty: number
          reserved_qty: number
          value: number
          last_moved_at: string | null
        }
        Insert: {
          org_id: string
          branch_id: string
          product_id: string
          bin_id: string
          qty?: number
          reserved_qty?: number
          value?: number
          last_moved_at?: string | null
        }
        Update: {
          org_id?: string
          branch_id?: string
          product_id?: string
          bin_id?: string
          qty?: number
          reserved_qty?: number
          value?: number
          last_moved_at?: string | null
        }
        Relationships: []
      }
      stock_count_lines: {
        Row: {
          id: string
          org_id: string
          count_id: string
          product_id: string
          bin_id: string
          system_qty: number
          counted_qty: number | null
          variance: number | null
          counted_by: string | null
          counted_at: string | null
        }
        Insert: {
          id?: string
          org_id: string
          count_id: string
          product_id: string
          bin_id: string
          system_qty: number
          counted_qty?: number | null
          counted_by?: string | null
          counted_at?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          count_id?: string
          product_id?: string
          bin_id?: string
          system_qty?: number
          counted_qty?: number | null
          counted_by?: string | null
          counted_at?: string | null
        }
        Relationships: []
      }
      stock_counts: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          warehouse_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          frozen_at: string | null
          notes: string | null
          adjustment_doc_id: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
          cancel_reason: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          warehouse_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          frozen_at?: string | null
          notes?: string | null
          adjustment_doc_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
          cancel_reason?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          warehouse_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          frozen_at?: string | null
          notes?: string | null
          adjustment_doc_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
          cancel_reason?: string | null
        }
        Relationships: []
      }
      stock_document_lines: {
        Row: {
          id: string
          org_id: string
          doc_id: string
          line_no: number
          product_id: string
          from_bin_id: string | null
          to_bin_id: string | null
          adj_sign: number
          qty: number
          unit_cost: number | null
          reason_code: string | null
          serials: string[]
          batch_no: string | null
          expiry_date: string | null
          received_qty: number
          damaged_qty: number
          short_qty: number
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          doc_id: string
          line_no?: number
          product_id: string
          from_bin_id?: string | null
          to_bin_id?: string | null
          adj_sign?: number
          qty: number
          unit_cost?: number | null
          reason_code?: string | null
          serials?: string[]
          batch_no?: string | null
          expiry_date?: string | null
          received_qty?: number
          damaged_qty?: number
          short_qty?: number
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          doc_id?: string
          line_no?: number
          product_id?: string
          from_bin_id?: string | null
          to_bin_id?: string | null
          adj_sign?: number
          qty?: number
          unit_cost?: number | null
          reason_code?: string | null
          serials?: string[]
          batch_no?: string | null
          expiry_date?: string | null
          received_qty?: number
          damaged_qty?: number
          short_qty?: number
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stock_documents: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_type: Database["public"]["Enums"]["stock_doc_type"]
          doc_no: string | null
          doc_date: string
          status: Database["public"]["Enums"]["doc_status"]
          transfer_stage: Database["public"]["Enums"]["transfer_stage"] | null
          dest_branch_id: string | null
          reason_code: string | null
          notes: string | null
          source_type: string | null
          source_id: string | null
          waybill_no: string | null
          job_order_id: string | null
          total_value: number
          validated_at: string | null
          validated_by: string | null
          dispatched_at: string | null
          dispatched_by: string | null
          received_at: string | null
          received_by: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_type: Database["public"]["Enums"]["stock_doc_type"]
          doc_no?: string | null
          doc_date?: string
          status?: Database["public"]["Enums"]["doc_status"]
          transfer_stage?: Database["public"]["Enums"]["transfer_stage"] | null
          dest_branch_id?: string | null
          reason_code?: string | null
          notes?: string | null
          source_type?: string | null
          source_id?: string | null
          waybill_no?: string | null
          job_order_id?: string | null
          total_value?: number
          validated_at?: string | null
          validated_by?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          received_at?: string | null
          received_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_type?: Database["public"]["Enums"]["stock_doc_type"]
          doc_no?: string | null
          doc_date?: string
          status?: Database["public"]["Enums"]["doc_status"]
          transfer_stage?: Database["public"]["Enums"]["transfer_stage"] | null
          dest_branch_id?: string | null
          reason_code?: string | null
          notes?: string | null
          source_type?: string | null
          source_id?: string | null
          waybill_no?: string | null
          job_order_id?: string | null
          total_value?: number
          validated_at?: string | null
          validated_by?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          received_at?: string | null
          received_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stock_ledger: {
        Row: {
          id: number
          org_id: string
          branch_id: string
          product_id: string
          bin_id: string
          bin_from_id: string | null
          bin_to_id: string | null
          move: Database["public"]["Enums"]["ledger_move"]
          qty_in: number
          qty_out: number
          unit_cost: number
          value: number
          running_qty: number
          running_value: number
          doc_type: string
          doc_id: string
          doc_no: string | null
          doc_line_id: string | null
          doc_date: string
          moved_at: string
          user_id: string | null
          serials: string[]
          notes: string | null
        }
        Insert: {
          id?: number
          org_id: string
          branch_id: string
          product_id: string
          bin_id: string
          bin_from_id?: string | null
          bin_to_id?: string | null
          move: Database["public"]["Enums"]["ledger_move"]
          qty_in?: number
          qty_out?: number
          unit_cost?: number
          value: number
          running_qty?: number
          running_value?: number
          doc_type: string
          doc_id: string
          doc_no?: string | null
          doc_line_id?: string | null
          doc_date: string
          moved_at?: string
          user_id?: string | null
          serials?: string[]
          notes?: string | null
        }
        Update: {
          id?: number
          org_id?: string
          branch_id?: string
          product_id?: string
          bin_id?: string
          bin_from_id?: string | null
          bin_to_id?: string | null
          move?: Database["public"]["Enums"]["ledger_move"]
          qty_in?: number
          qty_out?: number
          unit_cost?: number
          value?: number
          running_qty?: number
          running_value?: number
          doc_type?: string
          doc_id?: string
          doc_no?: string | null
          doc_line_id?: string | null
          doc_date?: string
          moved_at?: string
          user_id?: string | null
          serials?: string[]
          notes?: string | null
        }
        Relationships: []
      }
      survey_invitations: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          survey_id: string
          customer_id: string
          token: string
          sent_at: string | null
          responded_at: string | null
          expires_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          survey_id: string
          customer_id: string
          token?: string
          sent_at?: string | null
          responded_at?: string | null
          expires_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          survey_id?: string
          customer_id?: string
          token?: string
          sent_at?: string | null
          responded_at?: string | null
          expires_at?: string
        }
        Relationships: []
      }
      survey_questions: {
        Row: {
          id: string
          org_id: string
          survey_id: string
          sort_order: number
          question: string
          kind: string
          options: string[]
        }
        Insert: {
          id?: string
          org_id: string
          survey_id: string
          sort_order: number
          question: string
          kind: string
          options?: string[]
        }
        Update: {
          id?: string
          org_id?: string
          survey_id?: string
          sort_order?: number
          question?: string
          kind?: string
          options?: string[]
        }
        Relationships: []
      }
      survey_responses: {
        Row: {
          id: string
          org_id: string
          branch_id: string | null
          survey_id: string
          customer_id: string
          invitation_id: string | null
          nps: number
          answers: Json
          comment: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id?: string | null
          survey_id: string
          customer_id: string
          invitation_id?: string | null
          nps: number
          answers?: Json
          comment?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string | null
          survey_id?: string
          customer_id?: string
          invitation_id?: string | null
          nps?: number
          answers?: Json
          comment?: string | null
          created_at?: string
        }
        Relationships: []
      }
      surveys: {
        Row: {
          id: string
          org_id: string
          name: string
          intro: string | null
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          intro?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          intro?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      tax_group_rates: {
        Row: {
          tax_group_id: string
          tax_code: string
          org_id: string
        }
        Insert: {
          tax_group_id: string
          tax_code: string
          org_id: string
        }
        Update: {
          tax_group_id?: string
          tax_code?: string
          org_id?: string
        }
        Relationships: []
      }
      tax_groups: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          tax_class: Database["public"]["Enums"]["tax_class"]
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          tax_class: Database["public"]["Enums"]["tax_class"]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          tax_class?: Database["public"]["Enums"]["tax_class"]
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      tax_rates: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          rate: number
          effective_from: string
          effective_to: string | null
          output_account_id: string | null
          input_account_id: string | null
          is_recoverable: boolean
          sort_order: number
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          rate: number
          effective_from: string
          effective_to?: string | null
          output_account_id?: string | null
          input_account_id?: string | null
          is_recoverable?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          rate?: number
          effective_from?: string
          effective_to?: string | null
          output_account_id?: string | null
          input_account_id?: string | null
          is_recoverable?: boolean
          sort_order?: number
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ticket_messages: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          ticket_id: string
          author_user: string | null
          author_customer: string | null
          body: string
          is_internal: boolean
          attachment_paths: string[]
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          ticket_id: string
          author_user?: string | null
          author_customer?: string | null
          body: string
          is_internal?: boolean
          attachment_paths?: string[]
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          ticket_id?: string
          author_user?: string | null
          author_customer?: string | null
          body?: string
          is_internal?: boolean
          attachment_paths?: string[]
          created_at?: string
        }
        Relationships: []
      }
      ticket_sla_policies: {
        Row: {
          id: string
          org_id: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          first_response_hours: number
          resolution_hours: number
        }
        Insert: {
          id?: string
          org_id: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          first_response_hours: number
          resolution_hours: number
        }
        Update: {
          id?: string
          org_id?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          first_response_hours?: number
          resolution_hours?: number
        }
        Relationships: []
      }
      tickets: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          customer_id: string
          contact_id: string | null
          category: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          subject: string
          description: string
          invoice_id: string | null
          serial_no: string | null
          job_id: string | null
          assignee_id: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          source: string
          first_response_due: string | null
          resolution_due: string | null
          first_response_at: string | null
          resolved_at: string | null
          closed_at: string | null
          escalated_at: string | null
          rating: number | null
          rating_comment: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          customer_id: string
          contact_id?: string | null
          category: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          subject: string
          description: string
          invoice_id?: string | null
          serial_no?: string | null
          job_id?: string | null
          assignee_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          source?: string
          first_response_due?: string | null
          resolution_due?: string | null
          first_response_at?: string | null
          resolved_at?: string | null
          closed_at?: string | null
          escalated_at?: string | null
          rating?: number | null
          rating_comment?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          customer_id?: string
          contact_id?: string | null
          category?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          subject?: string
          description?: string
          invoice_id?: string | null
          serial_no?: string | null
          job_id?: string | null
          assignee_id?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          source?: string
          first_response_due?: string | null
          resolution_due?: string | null
          first_response_at?: string | null
          resolved_at?: string | null
          closed_at?: string | null
          escalated_at?: string | null
          rating?: number | null
          rating_comment?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      till_sessions: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          user_id: string
          doc_no: string | null
          opened_at: string
          opening_float: number
          closed_at: string | null
          denominations: Json | null
          counted_cash: number | null
          expected_cash: number | null
          variance: number | null
          status: Database["public"]["Enums"]["till_status"]
          z_report: Json | null
          notes: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          user_id: string
          doc_no?: string | null
          opened_at?: string
          opening_float?: number
          closed_at?: string | null
          denominations?: Json | null
          counted_cash?: number | null
          expected_cash?: number | null
          variance?: number | null
          status?: Database["public"]["Enums"]["till_status"]
          z_report?: Json | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          user_id?: string
          doc_no?: string | null
          opened_at?: string
          opening_float?: number
          closed_at?: string | null
          denominations?: Json | null
          counted_cash?: number | null
          expected_cash?: number | null
          variance?: number | null
          status?: Database["public"]["Enums"]["till_status"]
          z_report?: Json | null
          notes?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      transfer_discrepancies: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          transfer_id: string
          transfer_line_id: string
          product_id: string
          kind: string
          qty: number
          value: number
          reason: string
          adjustment_doc_id: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          transfer_id: string
          transfer_line_id: string
          product_id: string
          kind: string
          qty: number
          value?: number
          reason: string
          adjustment_doc_id?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          transfer_id?: string
          transfer_line_id?: string
          product_id?: string
          kind?: string
          qty?: number
          value?: number
          reason?: string
          adjustment_doc_id?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      transfer_receipts: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          transfer_id: string
          received_at: string
          received_by: string | null
          is_final: boolean
          notes: string | null
          lines: Json
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          transfer_id: string
          received_at?: string
          received_by?: string | null
          is_final?: boolean
          notes?: string | null
          lines: Json
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          transfer_id?: string
          received_at?: string
          received_by?: string | null
          is_final?: boolean
          notes?: string | null
          lines?: Json
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      units: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      user_branches: {
        Row: {
          user_id: string
          branch_id: string
          org_id: string
          is_default: boolean
          is_manager: boolean
        }
        Insert: {
          user_id: string
          branch_id: string
          org_id: string
          is_default?: boolean
          is_manager?: boolean
        }
        Update: {
          user_id?: string
          branch_id?: string
          org_id?: string
          is_default?: boolean
          is_manager?: boolean
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          user_id: string
          role_id: string
          org_id: string
        }
        Insert: {
          user_id: string
          role_id: string
          org_id: string
        }
        Update: {
          user_id?: string
          role_id?: string
          org_id?: string
        }
        Relationships: []
      }
      vehicle_documents: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          vehicle_id: string
          doc_type: string
          doc_no: string | null
          issued_on: string | null
          expires_on: string | null
          file_path: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          vehicle_id: string
          doc_type: string
          doc_no?: string | null
          issued_on?: string | null
          expires_on?: string | null
          file_path?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          vehicle_id?: string
          doc_type?: string
          doc_no?: string | null
          issued_on?: string | null
          expires_on?: string | null
          file_path?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vehicle_issues: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          vehicle_id: string
          reported_by_driver_id: string | null
          reported_by_user: string | null
          description: string
          category: string
          severity: Database["public"]["Enums"]["issue_severity"]
          photo_paths: string[]
          status: string
          work_order_id: string | null
          resolved_at: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          vehicle_id: string
          reported_by_driver_id?: string | null
          reported_by_user?: string | null
          description: string
          category: string
          severity?: Database["public"]["Enums"]["issue_severity"]
          photo_paths?: string[]
          status?: string
          work_order_id?: string | null
          resolved_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          vehicle_id?: string
          reported_by_driver_id?: string | null
          reported_by_user?: string | null
          description?: string
          category?: string
          severity?: Database["public"]["Enums"]["issue_severity"]
          photo_paths?: string[]
          status?: string
          work_order_id?: string | null
          resolved_at?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          registration_no: string
          make: string | null
          model: string | null
          vehicle_type: string
          capacity_kg: number | null
          capacity_m3: number | null
          chassis_no: string | null
          odometer_km: number
          fuel_norm_km_per_l: number | null
          insurance_expiry: string | null
          roadworthy_expiry: string | null
          status: Database["public"]["Enums"]["vehicle_status"]
          current_issue_id: string | null
          photo_path: string | null
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          registration_no: string
          make?: string | null
          model?: string | null
          vehicle_type: string
          capacity_kg?: number | null
          capacity_m3?: number | null
          chassis_no?: string | null
          odometer_km?: number
          fuel_norm_km_per_l?: number | null
          insurance_expiry?: string | null
          roadworthy_expiry?: string | null
          status?: Database["public"]["Enums"]["vehicle_status"]
          current_issue_id?: string | null
          photo_path?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          registration_no?: string
          make?: string | null
          model?: string | null
          vehicle_type?: string
          capacity_kg?: number | null
          capacity_m3?: number | null
          chassis_no?: string | null
          odometer_km?: number
          fuel_norm_km_per_l?: number | null
          insurance_expiry?: string | null
          roadworthy_expiry?: string | null
          status?: Database["public"]["Enums"]["vehicle_status"]
          current_issue_id?: string | null
          photo_path?: string | null
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vendor_bill_lines: {
        Row: {
          id: string
          org_id: string
          bill_id: string
          line_no: number
          grn_line_id: string | null
          product_id: string | null
          account_id: string | null
          description: string | null
          qty: number
          unit_cost: number
          tax_class: Database["public"]["Enums"]["tax_class"]
          line_total: number | null
        }
        Insert: {
          id?: string
          org_id: string
          bill_id: string
          line_no?: number
          grn_line_id?: string | null
          product_id?: string | null
          account_id?: string | null
          description?: string | null
          qty: number
          unit_cost: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
        }
        Update: {
          id?: string
          org_id?: string
          bill_id?: string
          line_no?: number
          grn_line_id?: string | null
          product_id?: string | null
          account_id?: string | null
          description?: string | null
          qty?: number
          unit_cost?: number
          tax_class?: Database["public"]["Enums"]["tax_class"]
        }
        Relationships: []
      }
      vendor_bills: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          vendor_bill_no: string | null
          doc_date: string
          due_date: string | null
          vendor_id: string
          po_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          subtotal: number
          tax_total: number
          grand_total: number
          taxes: Json
          match_warnings: Json
          journal_id: string | null
          notes: string | null
          validated_at: string | null
          validated_by: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          vendor_bill_no?: string | null
          doc_date?: string
          due_date?: string | null
          vendor_id: string
          po_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          tax_total?: number
          grand_total?: number
          taxes?: Json
          match_warnings?: Json
          journal_id?: string | null
          notes?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          vendor_bill_no?: string | null
          doc_date?: string
          due_date?: string | null
          vendor_id?: string
          po_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal?: number
          tax_total?: number
          grand_total?: number
          taxes?: Json
          match_warnings?: Json
          journal_id?: string | null
          notes?: string | null
          validated_at?: string | null
          validated_by?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vendor_contacts: {
        Row: {
          id: string
          org_id: string
          vendor_id: string
          name: string
          role: string | null
          phone: string | null
          email: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          vendor_id: string
          name: string
          role?: string | null
          phone?: string | null
          email?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          vendor_id?: string
          name?: string
          role?: string | null
          phone?: string | null
          email?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vendor_payment_allocations: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          payment_id: string | null
          debit_note_id: string | null
          bill_id: string
          amount: number
          is_reversed: boolean
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          payment_id?: string | null
          debit_note_id?: string | null
          bill_id: string
          amount: number
          is_reversed?: boolean
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          payment_id?: string | null
          debit_note_id?: string | null
          bill_id?: string
          amount?: number
          is_reversed?: boolean
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      vendor_payments: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          doc_date: string
          vendor_id: string
          method: Database["public"]["Enums"]["payment_method"]
          bank_account_id: string | null
          reference: string | null
          gross_amount: number
          wht_rate: number
          wht_amount: number
          net_amount: number
          cheque_no: string | null
          status: Database["public"]["Enums"]["doc_status"]
          journal_id: string | null
          notes: string | null
          posted_at: string | null
          posted_by: string | null
          reversal_of_id: string | null
          reversed_by_id: string | null
          cancel_reason: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          doc_date?: string
          vendor_id: string
          method: Database["public"]["Enums"]["payment_method"]
          bank_account_id?: string | null
          reference?: string | null
          gross_amount: number
          wht_rate?: number
          wht_amount?: number
          net_amount?: number
          cheque_no?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          doc_date?: string
          vendor_id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          bank_account_id?: string | null
          reference?: string | null
          gross_amount?: number
          wht_rate?: number
          wht_amount?: number
          net_amount?: number
          cheque_no?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          journal_id?: string | null
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reversal_of_id?: string | null
          reversed_by_id?: string | null
          cancel_reason?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vendors: {
        Row: {
          id: string
          org_id: string
          code: string
          name: string
          tin: string | null
          phone: string | null
          email: string | null
          address: string | null
          payment_terms_id: string | null
          default_account_id: string | null
          bank_name: string | null
          bank_account_name: string | null
          bank_account_no: string | null
          momo_number: string | null
          momo_network: string | null
          wht_applicable: boolean
          wht_rate: number | null
          tags: string[]
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          name: string
          tin?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          payment_terms_id?: string | null
          default_account_id?: string | null
          bank_name?: string | null
          bank_account_name?: string | null
          bank_account_no?: string | null
          momo_number?: string | null
          momo_network?: string | null
          wht_applicable?: boolean
          wht_rate?: number | null
          tags?: string[]
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          name?: string
          tin?: string | null
          phone?: string | null
          email?: string | null
          address?: string | null
          payment_terms_id?: string | null
          default_account_id?: string | null
          bank_name?: string | null
          bank_account_name?: string | null
          bank_account_no?: string | null
          momo_number?: string | null
          momo_network?: string | null
          wht_applicable?: boolean
          wht_rate?: number | null
          tags?: string[]
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      warehouses: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          code: string
          name: string
          is_in_transit: boolean
          is_active: boolean
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          code: string
          name: string
          is_in_transit?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          code?: string
          name?: string
          is_in_transit?: boolean
          is_active?: boolean
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      waybills: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          job_id: string
          doc_no: string
          token_hash: string
          token_expires_at: string
          opened_at: string | null
          driver_accepted_at: string | null
          signed_pdf_path: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          job_id: string
          doc_no: string
          token_hash: string
          token_expires_at: string
          opened_at?: string | null
          driver_accepted_at?: string | null
          signed_pdf_path?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          job_id?: string
          doc_no?: string
          token_hash?: string
          token_expires_at?: string
          opened_at?: string | null
          driver_accepted_at?: string | null
          signed_pdf_path?: string | null
          created_at?: string
        }
        Relationships: []
      }
      wht_certificates: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          cert_no: string
          direction: string
          vendor_id: string | null
          customer_id: string | null
          vendor_payment_id: string | null
          receipt_id: string | null
          gross_amount: number
          rate: number
          wht_amount: number
          issued_on: string
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          cert_no: string
          direction: string
          vendor_id?: string | null
          customer_id?: string | null
          vendor_payment_id?: string | null
          receipt_id?: string | null
          gross_amount: number
          rate: number
          wht_amount: number
          issued_on: string
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          cert_no?: string
          direction?: string
          vendor_id?: string | null
          customer_id?: string | null
          vendor_payment_id?: string | null
          receipt_id?: string | null
          gross_amount?: number
          rate?: number
          wht_amount?: number
          issued_on?: string
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      work_order_lines: {
        Row: {
          id: string
          org_id: string
          work_order_id: string
          kind: string
          description: string
          qty: number
          unit_cost: number
          line_total: number | null
        }
        Insert: {
          id?: string
          org_id: string
          work_order_id: string
          kind: string
          description: string
          qty?: number
          unit_cost: number
        }
        Update: {
          id?: string
          org_id?: string
          work_order_id?: string
          kind?: string
          description?: string
          qty?: number
          unit_cost?: number
        }
        Relationships: []
      }
      work_orders: {
        Row: {
          id: string
          org_id: string
          branch_id: string
          doc_no: string | null
          vehicle_id: string
          vendor_id: string | null
          issue_ids: string[]
          description: string | null
          start_date: string | null
          end_date: string | null
          downtime_days: number | null
          odometer_km: number | null
          status: string
          total_cost: number
          vendor_bill_id: string | null
          schedule_id: string | null
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          org_id: string
          branch_id: string
          doc_no?: string | null
          vehicle_id: string
          vendor_id?: string | null
          issue_ids?: string[]
          description?: string | null
          start_date?: string | null
          end_date?: string | null
          odometer_km?: number | null
          status?: string
          total_cost?: number
          vendor_bill_id?: string | null
          schedule_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          org_id?: string
          branch_id?: string
          doc_no?: string | null
          vehicle_id?: string
          vendor_id?: string | null
          issue_ids?: string[]
          description?: string | null
          start_date?: string | null
          end_date?: string | null
          odometer_km?: number | null
          status?: string
          total_cost?: number
          vendor_bill_id?: string | null
          schedule_id?: string | null
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      v_available_by_branch: {
        Row: {
          org_id: string | null
          branch_id: string | null
          product_id: string | null
          on_hand: number | null
          sellable_qty: number | null
          reserved_qty: number | null
          available_qty: number | null
          value: number | null
        }
        Relationships: []
      }
      v_bill_balances: {
        Row: {
          bill_id: string | null
          org_id: string | null
          branch_id: string | null
          vendor_id: string | null
          doc_no: string | null
          vendor_bill_no: string | null
          doc_date: string | null
          due_date: string | null
          grand_total: number | null
          paid: number | null
          balance_due: number | null
          days_overdue: number | null
        }
        Relationships: []
      }
      v_customer_advances: {
        Row: {
          receipt_id: string | null
          org_id: string | null
          branch_id: string | null
          customer_id: string | null
          doc_no: string | null
          doc_date: string | null
          online_order_id: string | null
          amount: number | null
          applied: number | null
          refunded: number | null
          balance: number | null
        }
        Relationships: []
      }
      v_customer_aging: {
        Row: {
          org_id: string | null
          branch_id: string | null
          customer_id: string | null
          display_name: string | null
          current: number | null
          d1_30: number | null
          d31_60: number | null
          d61_90: number | null
          d90_plus: number | null
          total: number | null
        }
        Relationships: []
      }
      v_customer_balances: {
        Row: {
          customer_id: string | null
          org_id: string | null
          code: string | null
          display_name: string | null
          credit_limit: number | null
          home_branch_id: string | null
          invoices_open: number | null
          unallocated_credit: number | null
          balance: number | null
          overdue: number | null
          advance_balance: number | null
          pending_cheques: number | null
          available_credit: number | null
        }
        Relationships: []
      }
      v_daily_cash: {
        Row: {
          org_id: string | null
          branch_id: string | null
          doc_date: string | null
          method: string | null
          till_session_id: string | null
          cashier_id: string | null
          receipts: number | null
          amount: number | null
        }
        Relationships: []
      }
      v_invoice_balances: {
        Row: {
          invoice_id: string | null
          org_id: string | null
          branch_id: string | null
          customer_id: string | null
          doc_no: string | null
          doc_date: string | null
          due_date: string | null
          grand_total: number | null
          paid: number | null
          credited: number | null
          balance_due: number | null
          days_overdue: number | null
          voided_at: string | null
        }
        Relationships: []
      }
      v_invoice_register: {
        Row: {
          id: string | null
          org_id: string | null
          branch_id: string | null
          branch_code: string | null
          doc_no: string | null
          doc_date: string | null
          due_date: string | null
          status: Database["public"]["Enums"]["doc_status"] | null
          customer_id: string | null
          customer_name: string | null
          tier_name: string | null
          subtotal: number | null
          discount: number | null
          taxable_total: number | null
          tax_total: number | null
          grand_total: number | null
          balance_due: number | null
          is_pos: boolean | null
          voided_at: string | null
          sales_rep: string | null
          created_at: string | null
        }
        Relationships: []
      }
      v_product_list: {
        Row: {
          id: string | null
          org_id: string | null
          sku: string | null
          name: string | null
          description: string | null
          category_id: string | null
          brand: string | null
          unit_id: string | null
          tax_class: Database["public"]["Enums"]["tax_class"] | null
          is_serial_tracked: boolean | null
          is_batch_tracked: boolean | null
          is_service: boolean | null
          avg_cost: number | null
          last_cost: number | null
          default_reorder_level: number | null
          default_reorder_qty: number | null
          primary_image_path: string | null
          thumb_path: string | null
          is_active: boolean | null
          show_in_store: boolean | null
          created_at: string | null
          created_by: string | null
          updated_at: string | null
          updated_by: string | null
          category_name: string | null
          unit_code: string | null
          general_price: number | null
          total_on_hand: number | null
        }
        Relationships: []
      }
      v_sales_profitability: {
        Row: {
          org_id: string | null
          branch_id: string | null
          doc_date: string | null
          invoice_id: string | null
          doc_no: string | null
          customer_id: string | null
          price_tier_id: string | null
          sales_rep_id: string | null
          product_id: string | null
          category_id: string | null
          qty: number | null
          revenue: number | null
          cogs: number | null
          gross_profit: number | null
        }
        Relationships: []
      }
      v_stock_on_hand: {
        Row: {
          org_id: string | null
          branch_id: string | null
          branch_code: string | null
          warehouse_id: string | null
          warehouse_name: string | null
          bin_id: string | null
          bin_code: string | null
          bin_type: Database["public"]["Enums"]["bin_type"] | null
          is_sellable: boolean | null
          product_id: string | null
          sku: string | null
          product_name: string | null
          category_id: string | null
          category_name: string | null
          qty: number | null
          reserved_qty: number | null
          available_qty: number | null
          avg_cost: number | null
          value: number | null
          last_moved_at: string | null
        }
        Relationships: []
      }
      v_trial_balance: {
        Row: {
          org_id: string | null
          branch_id: string | null
          account_id: string | null
          code: string | null
          name: string | null
          account_type: Database["public"]["Enums"]["account_type"] | null
          debit: number | null
          credit: number | null
          balance: number | null
        }
        Relationships: []
      }
      v_upcoming_payments: {
        Row: {
          kind: string | null
          id: string | null
          org_id: string | null
          branch_id: string | null
          customer_id: string | null
          display_name: string | null
          ref: string | null
          amount: number | null
          due_on: string | null
          bucket: string | null
          status: string | null
          detail: string | null
        }
        Relationships: []
      }
      v_vendor_aging: {
        Row: {
          org_id: string | null
          branch_id: string | null
          vendor_id: string | null
          vendor_name: string | null
          current: number | null
          d1_30: number | null
          d31_60: number | null
          d61_90: number | null
          d90_plus: number | null
          total: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_transfer: { Args: { p_id: string; p_lines: Json; p_notes?: string }; Returns: Json }
      account_for: { Args: { p_org: string; p_role: string }; Returns: string }
      allocate_receipt: { Args: { p_id: string; p_allocs?: Json }; Returns: Json }
      apply_advance: { Args: { p_customer: string; p_invoice: string; p_amount: number }; Returns: Json }
      apply_advance_internal: { Args: { p_customer: string; p_invoice: string; p_amount: number; p_order?: string }; Returns: number }
      apply_receipt_cost: { Args: { p_product: string; p_qty: number; p_unit_cost: number; p_source_type: string; p_source_id: string }; Returns: number }
      apply_rounding: { Args: { p_value: number; p_rule: Database["public"]["Enums"]["rounding_rule"] }; Returns: number }
      apply_value_to_cost: { Args: { p_product: string; p_value: number; p_source_type: string; p_source_id: string }; Returns: number }
      approval_check: { Args: { p_org: string; p_branch: string; p_rule: string; p_doc_type: string; p_doc_id: string; p_amount: number; p_doc_no?: string; p_details?: Json }; Returns: Json }
      approve_driver_payout: { Args: { p_id: string }; Returns: Json }
      approve_po: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["purchase_orders"]["Row"] }
      approve_requisition: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["purchase_requisitions"]["Row"] }
      assert_period_open: { Args: { p_org: string; p_date: string }; Returns: string }
      assign_job: { Args: { p_job: string; p_driver: string; p_vehicle: string }; Returns: Json }
      attendance_punch: { Args: { p_action: string; p_lat: number; p_lng: number; p_selfie?: string; p_kiosk_staff_id?: string; p_pin?: string }; Returns: Database["public"]["Tables"]["attendance_logs"]["Row"] }
      auth_customer_id: { Args: {  }; Returns: string }
      auth_driver_id: { Args: {  }; Returns: string }
      auth_employee_id: { Args: {  }; Returns: string }
      auth_org_id: { Args: {  }; Returns: string }
      auto_close_attendance: { Args: {  }; Returns: number }
      auto_match_statement: { Args: { p_statement: string; p_days?: number }; Returns: number }
      available_qty: { Args: { p_product: string; p_branch: string }; Returns: number }
      backup_tables: { Args: {  }; Returns: string[] }
      begin_posting: { Args: {  }; Returns: undefined }
      bootstrap_super_admin: { Args: { p_email: string }; Returns: Json }
      bounce_cheque: { Args: { p_id: string; p_reason: string; p_bank_charges?: number; p_rebill?: boolean }; Returns: Json }
      calc_document: { Args: { p_org: string; p_date: string; p_exempt: boolean; p_lines: Json; p_invoice_discount: number }; Returns: Json }
      calc_tax_breakdown: { Args: { p_org: string; p_date: string; p_lines: Json; p_rounding?: string }; Returns: { code: string | null; name: string | null; rate: number | null; taxable: number | null; amount: number | null; output_account_id: string | null; input_account_id: string | null }[] }
      campaign_recipients: { Args: { p_org: string; p_segment: Json }; Returns: { customer_id: string | null; phone: string | null; display_name: string | null; branch_id: string | null }[] }
      can_access_branch: { Args: { p_branch: string }; Returns: boolean }
      cancel_cheque: { Args: { p_id: string; p_reason: string }; Returns: Database["public"]["Tables"]["cheques"]["Row"] }
      cancel_document: { Args: { p_table: string; p_id: string; p_reason: string }; Returns: undefined }
      cancel_document_generic: { Args: { p_table: string; p_id: string; p_reason: string }; Returns: undefined }
      check_credit: { Args: { p_customer: string; p_new?: number; p_exclude_invoice?: string }; Returns: Json }
      check_serials: { Args: { p_product: string; p_serials: string[] }; Returns: Json }
      clear_cheque: { Args: { p_id: string; p_cleared_on: string; p_bank_ref: string }; Returns: Json }
      close_attendance_month: { Args: { p_branch: string; p_year: number; p_month: number }; Returns: Database["public"]["Tables"]["attendance_months"]["Row"] }
      close_po: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["purchase_orders"]["Row"] }
      close_till: { Args: { p_id: string; p_denoms: Json; p_notes?: string }; Returns: Database["public"]["Tables"]["till_sessions"]["Row"] }
      complete_reconciliation: { Args: { p_statement: string }; Returns: Database["public"]["Tables"]["reconciliations"]["Row"] }
      complete_work_order: { Args: { p_id: string; p_end: string; p_odometer?: number }; Returns: Json }
      compute_tier_price: { Args: { p_cost: number; p_method: Database["public"]["Enums"]["price_method"]; p_value: number; p_rounding: Database["public"]["Enums"]["rounding_rule"] }; Returns: number }
      convert_lead: { Args: { p_lead: string; p_tier?: string }; Returns: string }
      convert_online_order: { Args: { p_id: string }; Returns: Json }
      convert_proforma: { Args: { p_id: string }; Returns: string }
      correct_attendance: { Args: { p_log: string; p_in: string; p_out: string; p_reason: string }; Returns: Database["public"]["Tables"]["attendance_logs"]["Row"] }
      create_and_post_receipt: { Args: { p_org: string; p_branch: string; p_customer: string; p_method: Database["public"]["Enums"]["payment_method"]; p_amount: number; p_reference: string; p_bank_account: string; p_date: string; p_till: string; p_allocs: Json; p_is_advance: boolean; p_notes: string; p_send_sms?: boolean; p_cheque?: string; p_hubtel?: string; p_order?: string }; Returns: Database["public"]["Tables"]["receipts"]["Row"] }
      create_branch: { Args: { p_org: string; p_code: string; p_name: string; p_address?: string; p_phone?: string; p_lat?: number; p_lng?: number }; Returns: string }
      create_fiscal_year: { Args: { p_name: string; p_start: string; p_org?: string }; Returns: string }
      create_job_for_transfer: { Args: { p_transfer: string; p_driver: string; p_vehicle: string }; Returns: string }
      create_ticket: { Args: { p: Json }; Returns: Database["public"]["Tables"]["tickets"]["Row"] }
      customer_ar_balance: { Args: { p_customer: string; p_branch?: string }; Returns: number }
      dashboard_summary: { Args: { p_branch?: string }; Returns: Json }
      data_health_checks: { Args: {  }; Returns: { check_name: string | null; ok: boolean | null; difference: number | null; details: Json | null }[] }
      decide_approval: { Args: { p_id: string; p_approve: boolean; p_comment?: string }; Returns: Database["public"]["Tables"]["approvals"]["Row"] }
      decide_leave: { Args: { p_id: string; p_approve: boolean; p_note?: string }; Returns: Database["public"]["Tables"]["leave_requests"]["Row"] }
      decide_price_changes: { Args: { p_ids: string[]; p_approve: boolean }; Returns: number }
      decide_profile_change: { Args: { p_id: string; p_approve: boolean; p_note?: string }; Returns: undefined }
      deposit_account_for: { Args: { p_org: string; p_branch: string; p_method: Database["public"]["Enums"]["payment_method"] }; Returns: string }
      deposit_cheque: { Args: { p_id: string; p_deposited_on: string; p_account?: string }; Returns: Database["public"]["Tables"]["cheques"]["Row"] }
      discount_limit_pct: { Args: { p_customer: string }; Returns: number }
      dispatch_transfer: { Args: { p_id: string; p_create_job?: boolean; p_driver?: string; p_vehicle?: string }; Returns: Json }
      distance_m: { Args: { lat1: number; lng1: number; lat2: number; lng2: number }; Returns: number }
      driver_job_action: { Args: { p_job: string; p_token: string; p_action: string; p_data?: Json }; Returns: Json }
      effective_tax_rates: { Args: { p_org: string; p_class: Database["public"]["Enums"]["tax_class"]; p_date: string }; Returns: { code: string | null; name: string | null; rate: number | null; output_account_id: string | null; input_account_id: string | null; sort_order: number | null }[] }
      enqueue_sms: { Args: { p_org: string; p_branch: string; p_event: string; p_phone: string; p_vars: Json; p_related_type?: string; p_related_id?: string; p_customer?: string; p_campaign?: string; p_body_override?: string }; Returns: string }
      escalate_overdue_tickets: { Args: {  }; Returns: number }
      get_setting: { Args: { p_org: string; p_key: string; p_branch?: string }; Returns: Json }
      gl_post: { Args: { p_org: string; p_branch: string; p_date: string; p_source_type: string; p_source_id: string; p_source_no: string; p_memo: string; p_lines: Json }; Returns: string }
      gl_reverse: { Args: { p_journal: string; p_date: string; p_memo: string }; Returns: string }
      global_search: { Args: { p_q: string; p_limit?: number }; Returns: { kind: string | null; id: string | null; title: string | null; subtitle: string | null; link: string | null; rank: number | null }[] }
      has_all_branches: { Args: {  }; Returns: boolean }
      has_permission: { Args: { p_code: string }; Returns: boolean }
      hubtel_apply_callback: { Args: { p_client_reference: string; p_success: boolean; p_amount: number; p_fees: number; p_hubtel_id: string; p_payload: Json }; Returns: Json }
      hubtel_create_public: { Args: { p_token: string; p_kind: string; p_amount: number; p_phone: string; p_network?: string }; Returns: Database["public"]["Tables"]["hubtel_transactions"]["Row"] }
      hubtel_create_transaction: { Args: { p_kind: string; p_invoice: string; p_order: string; p_amount: number; p_phone: string; p_network?: string }; Returns: Database["public"]["Tables"]["hubtel_transactions"]["Row"] }
      hubtel_pending_for_check: { Args: { p_minutes?: number; p_limit?: number }; Returns: Database["public"]["Tables"]["hubtel_transactions"]["Row"][] }
      hubtel_record_request: { Args: { p_client_reference: string; p_request: Json; p_response: Json; p_checkout_url: string; p_hubtel_id: string; p_error: string }; Returns: undefined }
      impersonate: { Args: { p_user: string }; Returns: undefined }
      import_rows: { Args: { p_table: string; p_rows: Json; p_upsert?: boolean; p_dry_run?: boolean; p_file?: string }; Returns: Json }
      invoke_edge_function: { Args: { p_name: string; p_body?: Json }; Returns: number }
      issue_fuel: { Args: { p_id: string; p_approve: boolean }; Returns: Database["public"]["Tables"]["fuel_logs"]["Row"] }
      issue_proforma: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["proformas"]["Row"] }
      issue_waybill: { Args: { p_job: string }; Returns: string }
      job_detail_json: { Args: { p_job: string }; Returns: Json }
      job_for_driver: { Args: { p_job: string; p_token: string }; Returns: Database["public"]["Tables"]["job_orders"]["Row"] }
      launch_campaign: { Args: { p_id: string }; Returns: Json }
      load_demo_opening_stock: { Args: { p_org: string }; Returns: undefined }
      load_demo_transactions: { Args: { p_org: string }; Returns: undefined }
      local_today: { Args: { p_org?: string }; Returns: string }
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: undefined }
      mark_password_changed: { Args: {  }; Returns: undefined }
      mark_printed: { Args: { p_doc_type: string; p_id: string }; Returns: undefined }
      match_rate_card: { Args: { p_org: string; p_branch: string; p_type: Database["public"]["Enums"]["job_type"]; p_origin: string; p_dest: string; p_km: number; p_vehicle_type: string; p_date: string }; Returns: Database["public"]["Tables"]["rate_cards"]["Row"] }
      match_statement_line: { Args: { p_line: string; p_journal_line: string }; Returns: undefined }
      move_lead: { Args: { p_lead: string; p_stage: string; p_sort?: number; p_reason?: string }; Returns: Database["public"]["Tables"]["crm_leads"]["Row"] }
      my_session: { Args: {  }; Returns: Json }
      next_doc_number: { Args: { p_org: string; p_branch: string; p_doc_type: string; p_date?: string }; Returns: string }
      normalize_gh_phone: { Args: { p: string }; Returns: string }
      notify_permission: { Args: { p_org: string; p_branch: string; p_perm: string; p_event: string; p_title: string; p_body: string; p_link: string }; Returns: number }
      notify_user: { Args: { p_user: string; p_event: string; p_title: string; p_body: string; p_link: string; p_branch?: string }; Returns: undefined }
      online_order_set_status: { Args: { p_id: string; p_status: Database["public"]["Enums"]["online_order_status"]; p_note?: string }; Returns: Database["public"]["Tables"]["online_orders"]["Row"] }
      open_till: { Args: { p_branch: string; p_float: number }; Returns: Database["public"]["Tables"]["till_sessions"]["Row"] }
      otp_check: { Args: { p_phone: string; p_purpose: string; p_code: string }; Returns: Json }
      otp_create: { Args: { p_phone: string; p_purpose: string; p_ip: string }; Returns: Json }
      override_discount_with_pin: { Args: { p_invoice: string; p_manager: string; p_pin: string }; Returns: Json }
      pay_driver_payout: { Args: { p_id: string; p_method: Database["public"]["Enums"]["payment_method"]; p_account: string }; Returns: Json }
      period_for: { Args: { p_org: string; p_date: string }; Returns: Database["public"]["Tables"]["fiscal_periods"]["Row"] }
      place_online_order: { Args: { p: Json }; Returns: Json }
      portal_identities_for_phone: { Args: { p_phone: string }; Returns: Json }
      portal_invoices: { Args: {  }; Returns: Json[] }
      portal_statement: { Args: { p_from: string; p_to: string }; Returns: Json[] }
      portal_statement_detailed: { Args: { p_from: string; p_to: string }; Returns: Json[] }
      portal_summary: { Args: {  }; Returns: Json }
      pos_pay_and_post: { Args: { p_invoice: Json; p_payments: Json }; Returns: Json }
      post_account_transfer: { Args: { p_id: string }; Returns: Json }
      post_credit_note: { Args: { p_id: string }; Returns: Json }
      post_customer_opening_balance: { Args: { p_customer: string; p_branch: string; p_amount: number; p_date: string; p_ref: string; p_due?: string }; Returns: string }
      post_debit_note: { Args: { p_id: string }; Returns: Json }
      post_expense: { Args: { p_id: string }; Returns: Json }
      post_grn: { Args: { p_id: string }; Returns: Json }
      post_invoice: { Args: { p_id: string; p_paying_now?: number }; Returns: Json }
      post_journal: { Args: { p_id: string }; Returns: Json }
      post_landed_cost: { Args: { p_id: string }; Returns: Json }
      post_opening_balances: { Args: { p_branch: string; p_date: string; p_lines: Json }; Returns: string }
      post_receipt: { Args: { p_id: string }; Returns: Json }
      post_statement_line: { Args: { p_line: string; p_account: string; p_memo: string }; Returns: string }
      post_stock_count: { Args: { p_count: string }; Returns: Json }
      post_stock_document: { Args: { p_id: string }; Returns: Json }
      post_vendor_bill: { Args: { p_id: string }; Returns: Json }
      post_vendor_opening_balance: { Args: { p_vendor: string; p_branch: string; p_amount: number; p_date: string; p_ref: string; p_due?: string }; Returns: string }
      post_vendor_payment: { Args: { p_id: string; p_allocs?: Json }; Returns: Json }
      preview_campaign: { Args: { p_segment: Json; p_body: string }; Returns: Json }
      preview_document_totals: { Args: { p_date: string; p_customer: string; p_lines: Json; p_invoice_discount: number }; Returns: Json }
      proposed_price: { Args: { p_product: string; p_tier: string; p_cost?: number }; Returns: number }
      public_invoice: { Args: { p_token: string }; Returns: Json }
      rate_ticket: { Args: { p_ticket: string; p_rating: number; p_comment: string }; Returns: Database["public"]["Tables"]["tickets"]["Row"] }
      recalc_invoice: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["sales_invoices"]["Row"] }
      recalc_po: { Args: { p_id: string }; Returns: undefined }
      recalculate_prices: { Args: { p_product?: string; p_force_apply?: boolean }; Returns: Json }
      record_cheque: { Args: { p: Json }; Returns: Database["public"]["Tables"]["cheques"]["Row"] }
      record_count: { Args: { p_count: string; p_product: string; p_bin: string; p_qty: number }; Returns: undefined }
      record_login: { Args: { p_ip?: string; p_agent?: string; p_method?: string }; Returns: Json }
      refund_advance: { Args: { p_receipt: string; p_amount: number; p_method: Database["public"]["Enums"]["payment_method"]; p_bank_account: string; p_reason: string }; Returns: Json }
      release_order_reservations: { Args: { p_id: string }; Returns: undefined }
      render_template: { Args: { p_body: string; p_vars: Json }; Returns: string }
      reopen_invoice: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["sales_invoices"]["Row"] }
      replace_cheque: { Args: { p_id: string; p_new: Json }; Returns: Database["public"]["Tables"]["cheques"]["Row"] }
      reply_ticket: { Args: { p_ticket: string; p_body: string; p_internal?: boolean; p_attachments?: string[] }; Returns: Database["public"]["Tables"]["ticket_messages"]["Row"] }
      report_vehicle_issue: { Args: { p_vehicle: string; p_description: string; p_category: string; p_severity: Database["public"]["Enums"]["issue_severity"]; p_photos?: string[] }; Returns: string }
      request_fuel: { Args: { p_vehicle: string; p_litres: number; p_unit_price: number; p_odometer?: number; p_station?: string; p_notes?: string; p_job?: string }; Returns: string }
      request_profile_change: { Args: { p_changes: Json }; Returns: string }
      require_branch: { Args: { p_branch: string }; Returns: undefined }
      require_permission: { Args: { p_code: string }; Returns: undefined }
      requisition_from_reorder: { Args: { p_branch: string }; Returns: string }
      requisition_to_po: { Args: { p_id: string; p_vendor: string }; Returns: string }
      resend_waybill_link: { Args: { p_job: string }; Returns: Json }
      reset_demo: { Args: {  }; Returns: Json }
      resolve_price_rule: { Args: { p_product: string; p_tier: string }; Returns: { method: Database["public"]["Enums"]["price_method"] | null; value: number | null; rounding: Database["public"]["Enums"]["rounding_rule"] | null; tax_inclusive: boolean | null }[] }
      reverse_document: { Args: { p_type: string; p_id: string; p_reason: string }; Returns: Json }
      reverse_receipt: { Args: { p_id: string; p_reason: string }; Returns: Json }
      rpt_abc_analysis: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { product_id: string | null; sku: string | null; product: string | null; revenue: number | null; share_pct: number | null; cumulative_pct: number | null; abc_class: string | null }[] }
      rpt_absence_trend: { Args: { p_branch: string; p_months?: number }; Returns: { month: string | null; scheduled: number | null; present: number | null; absent: number | null; absence_pct: number | null }[] }
      rpt_adjustments: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { reason: string | null; user_name: string | null; documents: number | null; qty_in: number | null; qty_out: number | null; value: number | null }[] }
      rpt_attendance_month: { Args: { p_branch: string; p_year: number; p_month: number }; Returns: { employee_id: string | null; staff_id: string | null; full_name: string | null; department: string | null; days_scheduled: number | null; days_present: number | null; days_absent: number | null; late_count: number | null; late_minutes: number | null; hours_worked: number | null; overtime_hours: number | null; leave_days: number | null; missed_checkouts: number | null; out_of_geofence: number | null }[] }
      rpt_balance_sheet: { Args: { p_branch: string; p_as_of: string }; Returns: { section: string | null; account_id: string | null; code: string | null; name: string | null; amount: number | null }[] }
      rpt_below_reorder: { Args: { p_branch: string }; Returns: { product_id: string | null; sku: string | null; product: string | null; branch_id: string | null; available: number | null; reorder_level: number | null; reorder_qty: number | null; suggested_qty: number | null; last_cost: number | null }[] }
      rpt_branch_league: { Args: { p_from: string; p_to: string }; Returns: { branch_id: string | null; branch: string | null; sales: number | null; gross_profit: number | null; gp_pct: number | null; collections: number | null; dso_days: number | null; stock_value: number | null }[] }
      rpt_budget_vs_actual: { Args: { p_branch: string; p_year: number }; Returns: { account_id: string | null; code: string | null; name: string | null; month: number | null; budget: number | null; actual: number | null; variance: number | null }[] }
      rpt_cash_flow_indirect: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { section: string | null; item: string | null; amount: number | null }[] }
      rpt_cash_position: { Args: { p_branch?: string }; Returns: { bank_account_id: string | null; name: string | null; kind: string | null; branch_code: string | null; balance: number | null }[] }
      rpt_cash_receipts_payments: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { direction: string | null; category: string | null; amount: number | null }[] }
      rpt_collections_forecast: { Args: { p_branch: string; p_weeks?: number }; Returns: { week_start: string | null; invoices_due: number | null; cheques_clearing: number | null; total: number | null }[] }
      rpt_credit_utilisation: { Args: { p_branch?: string }; Returns: { customer_id: string | null; code: string | null; customer: string | null; credit_limit: number | null; balance: number | null; available: number | null; utilisation_pct: number | null; overdue: number | null }[] }
      rpt_crm_conversion: { Args: { p_branch: string; p_from: string; p_to: string; p_group?: string }; Returns: { key: string | null; label: string | null; leads: number | null; won: number | null; lost: number | null; conversion_pct: number | null; won_value: number | null; avg_days_to_close: number | null }[] }
      rpt_customer_statement: { Args: { p_customer: string; p_from: string; p_to: string; p_branch?: string }; Returns: { line_date: string | null; doc_type: string | null; doc_no: string | null; description: string | null; debit: number | null; credit: number | null; balance: number | null }[] }
      rpt_customer_statement_detailed: { Args: { p_customer: string; p_from: string; p_to: string }; Returns: { invoice_id: string | null; doc_no: string | null; doc_date: string | null; due_date: string | null; grand_total: number | null; allocations: Json | null; paid: number | null; balance_due: number | null; days_overdue: number | null }[] }
      rpt_daily_cash: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { doc_date: string | null; branch_id: string | null; cashier: string | null; till_session_id: string | null; till_no: string | null; cash: number | null; momo: number | null; card: number | null; bank_transfer: number | null; cleared_cheques: number | null; advances: number | null; total: number | null; expected_cash: number | null; counted_cash: number | null; variance: number | null }[] }
      rpt_discounts: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { invoice_id: string | null; doc_no: string | null; doc_date: string | null; branch_id: string | null; cashier: string | null; customer: string | null; tier: string | null; is_walk_in: boolean | null; subtotal_before: number | null; discount: number | null; discount_pct: number | null; limit_pct: number | null; override_method: string | null; override_by: string | null; within_cashier_rule: boolean | null }[] }
      rpt_dso: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { branch_id: string | null; credit_sales: number | null; collections: number | null; ar_balance: number | null; dso_days: number | null; collection_efficiency_pct: number | null }[] }
      rpt_expense_analysis: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { account_id: string | null; code: string | null; name: string | null; month: string | null; amount: number | null }[] }
      rpt_fuel_efficiency: { Args: { p_branch: string; p_from: string; p_to: string; p_anomaly_pct?: number }; Returns: { vehicle_id: string | null; registration_no: string | null; litres: number | null; amount: number | null; km: number | null; km_per_litre: number | null; cost_per_km: number | null; norm_km_per_l: number | null; deviation_pct: number | null; anomaly: boolean | null }[] }
      rpt_general_ledger: { Args: { p_account: string; p_branch: string; p_from: string; p_to: string }; Returns: { line_date: string | null; journal_no: string | null; source_type: string | null; source_no: string | null; memo: string | null; branch_code: string | null; debit: number | null; credit: number | null; balance: number | null; journal_id: string | null; source_id: string | null }[] }
      rpt_grni: { Args: { p_branch: string }; Returns: { grn_id: string | null; doc_no: string | null; doc_date: string | null; vendor: string | null; total_value: number | null; billed_value: number | null; unbilled: number | null; age_days: number | null }[] }
      rpt_input_tax_register: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { doc_date: string | null; doc_no: string | null; doc_type: string | null; vendor: string | null; vendor_tin: string | null; vendor_ref: string | null; taxable: number | null; nhil: number | null; getfund: number | null; vat: number | null; total_tax: number | null }[] }
      rpt_inventory_turnover: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { product_id: string | null; sku: string | null; product: string | null; cogs: number | null; opening_value: number | null; closing_value: number | null; avg_inventory: number | null; turnover: number | null; days_of_stock: number | null }[] }
      rpt_invoice_aging: { Args: { p_branch: string }; Returns: { invoice_id: string | null; doc_no: string | null; customer: string | null; doc_date: string | null; due_date: string | null; days_overdue: number | null; bucket: string | null; balance_due: number | null }[] }
      rpt_jobs: { Args: { p_branch: string; p_from: string; p_to: string; p_group?: string }; Returns: { key: string | null; label: string | null; jobs: number | null; verified: number | null; cancelled: number | null; driver_amount: number | null; customer_charges: number | null; avg_hours: number | null }[] }
      rpt_lateness_ranking: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { employee_id: string | null; staff_id: string | null; full_name: string | null; late_days: number | null; late_minutes: number | null; early_leaves: number | null; missed_checkouts: number | null }[] }
      rpt_maintenance_cost: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { vehicle_id: string | null; registration_no: string | null; work_orders: number | null; cost: number | null; downtime_days: number | null; open_issues: number | null; status: string | null; current_issue: string | null }[] }
      rpt_nps: { Args: { p_from: string; p_to: string; p_survey?: string }; Returns: { month: string | null; responses: number | null; promoters: number | null; passives: number | null; detractors: number | null; nps: number | null }[] }
      rpt_output_tax_register: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { doc_date: string | null; doc_no: string | null; doc_type: string | null; customer: string | null; buyer_tin: string | null; taxable: number | null; nhil: number | null; getfund: number | null; vat: number | null; total_tax: number | null; exempt: boolean | null }[] }
      rpt_payment_schedule: { Args: { p_branch: string }; Returns: { week_start: string | null; vendor: string | null; bill_no: string | null; due_date: string | null; balance_due: number | null }[] }
      rpt_pipeline: { Args: { p_branch: string }; Returns: { stage_id: string | null; stage: string | null; sort_order: number | null; leads: number | null; value: number | null; weighted_value: number | null }[] }
      rpt_profit_and_loss: { Args: { p_branch: string; p_from: string; p_to: string; p_cmp_from?: string; p_cmp_to?: string }; Returns: { section: string | null; account_id: string | null; code: string | null; name: string | null; amount: number | null; compare_amount: number | null; pct_of_sales: number | null }[] }
      rpt_proforma_conversion: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { branch_id: string | null; issued: number | null; accepted: number | null; declined: number | null; converted: number | null; conversion_pct: number | null; issued_value: number | null; converted_value: number | null }[] }
      rpt_purchase_analysis: { Args: { p_dim: string; p_branch: string; p_from: string; p_to: string }; Returns: { key: string | null; label: string | null; qty: number | null; value: number | null; grns: number | null }[] }
      rpt_revenue_trend: { Args: { p_branch: string; p_months?: number }; Returns: { month: string | null; revenue: number | null; gross_profit: number | null; gp_pct: number | null; moving_avg_3: number | null; forecast: boolean | null }[] }
      rpt_rfm: { Args: { p_branch: string; p_risk_days?: number }; Returns: { customer_id: string | null; customer: string | null; last_purchase: string | null; recency_days: number | null; frequency: number | null; monetary: number | null; r_score: number | null; f_score: number | null; m_score: number | null; segment: string | null; at_risk: boolean | null }[] }
      rpt_sales_by: { Args: { p_dim: string; p_branch: string; p_from: string; p_to: string }; Returns: { key: string | null; label: string | null; qty: number | null; revenue: number | null; cogs: number | null; gross_profit: number | null; gp_pct: number | null; invoices: number | null }[] }
      rpt_sales_daily: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { doc_date: string | null; branch_id: string | null; invoices: number | null; gross: number | null; discounts: number | null; taxable: number | null; tax: number | null; total: number | null; cogs: number | null; gross_profit: number | null; gp_pct: number | null; avg_basket: number | null }[] }
      rpt_slow_moving: { Args: { p_branch: string; p_days?: number }; Returns: { product_id: string | null; sku: string | null; product: string | null; on_hand: number | null; value: number | null; last_sale: string | null; days_since_sale: number | null; dead: boolean | null }[] }
      rpt_sms_usage: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { month: string | null; event: string | null; messages: number | null; segments: number | null; delivered: number | null; failed: number | null; cost: number | null }[] }
      rpt_stock_card: { Args: { p_product: string; p_branch: string; p_from: string; p_to: string; p_bin?: string }; Returns: { id: number | null; moved_at: string | null; doc_date: string | null; branch_code: string | null; bin_code: string | null; bin_from: string | null; bin_to: string | null; move: string | null; qty_in: number | null; qty_out: number | null; unit_cost: number | null; value: number | null; running_qty: number | null; running_value: number | null; doc_type: string | null; doc_id: string | null; doc_no: string | null; user_name: string | null; notes: string | null }[] }
      rpt_stock_movement: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { product_id: string | null; sku: string | null; product: string | null; opening_qty: number | null; in_grn: number | null; in_transfer: number | null; in_adjust: number | null; in_return: number | null; out_sale: number | null; out_transfer: number | null; out_adjust: number | null; out_vendor_return: number | null; closing_qty: number | null; closing_value: number | null }[] }
      rpt_stock_valuation: { Args: { p_branch: string; p_group?: string }; Returns: { key: string | null; label: string | null; qty: number | null; value: number | null; avg_cost: number | null }[] }
      rpt_tax_return: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { month: string | null; branch_code: string | null; tax_code: string | null; output_tax: number | null; input_tax: number | null; net_payable: number | null; taxable_sales: number | null; exempt_sales: number | null }[] }
      rpt_ticket_sla: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { branch_id: string | null; category: string | null; tickets: number | null; open_now: number | null; first_response_met_pct: number | null; resolution_met_pct: number | null; avg_first_response_hours: number | null; avg_resolution_hours: number | null; avg_rating: number | null; escalated: number | null }[] }
      rpt_transfers_open: { Args: { p_branch: string }; Returns: { id: string | null; doc_no: string | null; doc_date: string | null; from_branch: string | null; to_branch: string | null; stage: string | null; dispatched_at: string | null; lines: number | null; qty: number | null; value: number | null; received_qty: number | null; discrepancy_qty: number | null }[] }
      rpt_trial_balance: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { account_id: string | null; code: string | null; name: string | null; account_type: Database["public"]["Enums"]["account_type"] | null; opening: number | null; debit: number | null; credit: number | null; closing: number | null }[] }
      rpt_vehicle_utilisation: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { vehicle_id: string | null; registration_no: string | null; jobs: number | null; active_days: number | null; period_days: number | null; utilisation_pct: number | null }[] }
      rpt_vendor_statement: { Args: { p_vendor: string; p_from: string; p_to: string }; Returns: { line_date: string | null; doc_type: string | null; doc_no: string | null; description: string | null; debit: number | null; credit: number | null; balance: number | null }[] }
      rpt_win_loss_reasons: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: { reason: string | null; leads: number | null; value: number | null }[] }
      run_auto_reversals: { Args: { p_today?: string }; Returns: number }
      run_birthday_sms: { Args: {  }; Returns: number }
      run_cheque_due_alerts: { Args: {  }; Returns: number }
      run_crm_reminders: { Args: {  }; Returns: number }
      run_driver_payout: { Args: { p_branch: string; p_from: string; p_to: string }; Returns: string }
      run_expiry_alerts: { Args: {  }; Returns: number }
      run_payment_reminders: { Args: {  }; Returns: number }
      run_recurring_journals: { Args: { p_today?: string }; Returns: number }
      run_scheduled_campaigns: { Args: {  }; Returns: number }
      save_credit_note: { Args: { p: Json }; Returns: Database["public"]["Tables"]["credit_notes"]["Row"] }
      save_proforma: { Args: { p: Json }; Returns: Database["public"]["Tables"]["proformas"]["Row"] }
      save_receipt: { Args: { p: Json }; Returns: Database["public"]["Tables"]["receipts"]["Row"] }
      save_sales_invoice: { Args: { p: Json }; Returns: Database["public"]["Tables"]["sales_invoices"]["Row"] }
      seed_org_defaults: { Args: { p_org: string }; Returns: undefined }
      send_direct_sms: { Args: { p_phone: string; p_message: string; p_related_type: string; p_related_id: string; p_branch?: string }; Returns: string }
      send_po: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["purchase_orders"]["Row"] }
      send_survey: { Args: { p_survey: string; p_customers: string[] }; Returns: number }
      set_issued_cheque_status: { Args: { p_id: string; p_status: Database["public"]["Enums"]["issued_cheque_status"]; p_on: string; p_reason?: string }; Returns: Database["public"]["Tables"]["issued_cheques"]["Row"] }
      set_kiosk_pin: { Args: { p_employee: string; p_pin: string }; Returns: undefined }
      set_manager_pin: { Args: { p_pin: string }; Returns: undefined }
      set_manual_price: { Args: { p_product: string; p_tier: string; p_price: number; p_reason: string }; Returns: undefined }
      set_period_status: { Args: { p_id: string; p_status: string }; Returns: Database["public"]["Tables"]["fiscal_periods"]["Row"] }
      set_proforma_response: { Args: { p_id: string; p_response: string; p_note?: string }; Returns: Database["public"]["Tables"]["proformas"]["Row"] }
      set_selected_branch: { Args: { p_branch: string }; Returns: undefined }
      set_setting: { Args: { p_key: string; p_value: Json; p_branch?: string }; Returns: undefined }
      set_ticket_status: { Args: { p_ticket: string; p_status: Database["public"]["Enums"]["ticket_status"] }; Returns: Database["public"]["Tables"]["tickets"]["Row"] }
      setting_bool: { Args: { p_org: string; p_key: string; p_default?: boolean; p_branch?: string }; Returns: boolean }
      setting_num: { Args: { p_org: string; p_key: string; p_default?: number; p_branch?: string }; Returns: number }
      setting_text: { Args: { p_org: string; p_key: string; p_default?: string; p_branch?: string }; Returns: string }
      shop_catalog: { Args: { p_branch?: string; p_search?: string; p_category?: string; p_limit?: number; p_offset?: number }; Returns: { id: string | null; sku: string | null; name: string | null; description: string | null; category: string | null; category_id: string | null; brand: string | null; image: string | null; price: number | null; price_includes_tax: boolean | null; availability: string | null; total_count: number | null }[] }
      shop_categories: { Args: {  }; Returns: Json }
      shop_company: { Args: {  }; Returns: Json }
      shop_product: { Args: { p_id: string; p_branch?: string }; Returns: Json }
      sms_claim_batch: { Args: { p_limit?: number }; Returns: Database["public"]["Tables"]["sms_queue"]["Row"][] }
      sms_delivery_report: { Args: { p_provider_id: string; p_delivered: boolean; p_payload: Json }; Returns: undefined }
      sms_mark_result: { Args: { p_id: string; p_ok: boolean; p_provider_id: string; p_cost: number; p_error: string }; Returns: undefined }
      sms_opt_out: { Args: { p_phone: string }; Returns: undefined }
      sms_segments: { Args: { p_text: string }; Returns: Json }
      staff_row_ok: { Args: { p_org: string; p_branch: string; p_perm: string }; Returns: boolean }
      start_stock_count: { Args: { p_branch: string; p_warehouse?: string; p_notes?: string }; Returns: string }
      start_work_order: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["work_orders"]["Row"] }
      stock_move: { Args: { p_org: string; p_branch: string; p_product: string; p_bin: string; p_qty: number; p_unit_cost: number; p_move: Database["public"]["Enums"]["ledger_move"]; p_doc_type: string; p_doc_id: string; p_doc_no: string; p_line: string; p_date: string; p_from?: string; p_to?: string; p_notes?: string; p_serials?: string[] }; Returns: number }
      storage_path_ok: { Args: { p_name: string; p_perm: string }; Returns: boolean }
      submit_survey: { Args: { p_token: string; p_nps: number; p_answers: Json; p_comment?: string }; Returns: boolean }
      survey_by_token: { Args: { p_token: string }; Returns: Json }
      tax_rate_sum: { Args: { p_org: string; p_class: Database["public"]["Enums"]["tax_class"]; p_date: string }; Returns: number }
      tier_price: { Args: { p_product: string; p_tier: string; p_at?: string }; Returns: number }
      update_my_profile: { Args: { p: Json }; Returns: Database["public"]["Tables"]["profiles"]["Row"] }
      upsert_staff_user: { Args: { p: Json }; Returns: Database["public"]["Tables"]["profiles"]["Row"] }
      user_branch_ids: { Args: {  }; Returns: string[] }
      validate_discount: { Args: { p_invoice: string }; Returns: Json }
      validate_invoice: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["sales_invoices"]["Row"] }
      validate_journal: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["journals"]["Row"] }
      validate_stock_document: { Args: { p_id: string }; Returns: Database["public"]["Tables"]["stock_documents"]["Row"] }
      vendor_ap_balance: { Args: { p_vendor: string }; Returns: number }
      verify_job: { Args: { p_job: string }; Returns: Database["public"]["Tables"]["job_orders"]["Row"] }
      void_invoice: { Args: { p_id: string; p_reason: string }; Returns: Json }
      warranty_lookup: { Args: { p_serial: string }; Returns: Json }
      waybill_view: { Args: { p_token: string }; Returns: Json }
      write_import_log: { Args: { p_entity: string; p_file: string; p_dry_run: boolean; p_total: number; p_inserted: number; p_updated: number; p_failed: number; p_errors: Json }; Returns: undefined }
    }
    Enums: {
      account_type: "asset" | "liability" | "equity" | "income" | "cost_of_sales" | "expense"
      approval_status: "pending" | "approved" | "rejected" | "cancelled"
      bin_type: "storage" | "sales_floor" | "receiving" | "damaged" | "quarantine" | "in_transit"
      cheque_status: "received" | "deposited" | "cleared" | "bounced" | "replaced" | "cancelled"
      credit_mode: "block" | "warn"
      customer_type: "individual" | "business"
      doc_status: "draft" | "validated" | "posted" | "cancelled"
      employment_status: "active" | "on_leave" | "terminated"
      issue_severity: "low" | "medium" | "high" | "blocking"
      issued_cheque_status: "issued" | "presented" | "cleared" | "returned" | "cancelled"
      job_status: "draft" | "assigned" | "accepted" | "in_transit" | "delivered" | "verified" | "cancelled"
      job_type: "pickup" | "delivery" | "transfer" | "other"
      ledger_move: "sale" | "grn" | "transfer_out" | "transfer_in" | "in_transit" | "positive_adj" | "negative_adj" | "return" | "count" | "vendor_return" | "cost_adjust"
      online_order_status: "new" | "accepted" | "picking" | "ready" | "out_for_delivery" | "completed" | "cancelled"
      payment_method: "cash" | "momo" | "card" | "bank_transfer" | "cheque" | "advance" | "credit"
      po_status: "draft" | "approved" | "sent" | "partially_received" | "received" | "closed" | "cancelled"
      portal_kind: "customer" | "driver" | "employee"
      price_method: "markup" | "margin" | "addon" | "manual"
      rounding_rule: "none" | "nearest_0_10" | "nearest_0_50" | "nearest_1_00" | "up_0_10" | "up_0_50" | "up_1_00"
      sms_status: "queued" | "sending" | "sent" | "delivered" | "failed" | "dead" | "skipped"
      stock_doc_type: "adjustment" | "bin_transfer" | "branch_transfer" | "count" | "sale" | "grn" | "customer_return" | "vendor_return"
      tax_class: "standard" | "zero_rated" | "exempt"
      ticket_priority: "low" | "normal" | "high" | "urgent"
      ticket_status: "open" | "in_progress" | "awaiting_customer" | "resolved" | "closed"
      till_status: "open" | "closed"
      transfer_stage: "draft" | "validated" | "dispatched" | "partially_received" | "received" | "cancelled"
      vehicle_status: "on_road" | "off_road" | "in_maintenance" | "available" | "on_job"
    }
    CompositeTypes: { [_ in never]: never }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Views<T extends keyof PublicSchema["Views"]> = PublicSchema["Views"][T]["Row"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
export type TableName = keyof PublicSchema["Tables"]
export type ViewName = keyof PublicSchema["Views"]
export type FunctionName = keyof PublicSchema["Functions"]