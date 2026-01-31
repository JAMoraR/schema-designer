import { createClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Define the database types
export interface Database {
  public: {
    Tables: {
      boards: {
        Row: {
          id: string
          user_id: string
          name: string
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          description?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      schema_tables: {
        Row: {
          id: string
          board_id: string
          name: string
          position_x: number
          position_y: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          board_id: string
          name: string
          position_x?: number
          position_y?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          board_id?: string
          name?: string
          position_x?: number
          position_y?: number
          created_at?: string
          updated_at?: string
        }
      }
      table_attributes: {
        Row: {
          id: string
          table_id: string
          name: string
          data_type: string
          is_primary_key: boolean
          is_foreign_key: boolean
          foreign_key_target: string | null
          position: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          table_id: string
          name: string
          data_type?: string
          is_primary_key?: boolean
          is_foreign_key?: boolean
          foreign_key_target?: string | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          table_id?: string
          name?: string
          data_type?: string
          is_primary_key?: boolean
          is_foreign_key?: boolean
          foreign_key_target?: string | null
          position?: number
          created_at?: string
          updated_at?: string
        }
      }
      table_relationships: {
        Row: {
          id: string
          board_id: string
          source_attribute_id: string
          target_attribute_id: string
          created_at: string
        }
        Insert: {
          id?: string
          board_id: string
          source_attribute_id: string
          target_attribute_id: string
          created_at?: string
        }
        Update: {
          id?: string
          board_id?: string
          source_attribute_id?: string
          target_attribute_id?: string
          created_at?: string
        }
      }
    }
  }
}

// Export individual types for easier use
export type Board = Database["public"]["Tables"]["boards"]["Row"]
export type SchemaTable = Database["public"]["Tables"]["schema_tables"]["Row"]
export type TableAttribute = Database["public"]["Tables"]["table_attributes"]["Row"]
export type TableRelationship = Database["public"]["Tables"]["table_relationships"]["Row"]
