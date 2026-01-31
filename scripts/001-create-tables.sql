-- Create users table (handled by Supabase Auth)
-- Create boards table
CREATE TABLE IF NOT EXISTS boards (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create tables table (for schema tables)
CREATE TABLE IF NOT EXISTS schema_tables (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  board_id UUID REFERENCES boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position_x INTEGER DEFAULT 0,
  position_y INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create attributes table
CREATE TABLE IF NOT EXISTS table_attributes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  table_id UUID REFERENCES schema_tables(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data_type TEXT NOT NULL DEFAULT 'VARCHAR',
  is_primary_key BOOLEAN DEFAULT FALSE,
  is_foreign_key BOOLEAN DEFAULT FALSE,
  foreign_key_target UUID REFERENCES table_attributes(id) ON DELETE SET NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create relationships table for tracking connections
CREATE TABLE IF NOT EXISTS table_relationships (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  board_id UUID REFERENCES boards(id) ON DELETE CASCADE,
  source_attribute_id UUID REFERENCES table_attributes(id) ON DELETE CASCADE,
  target_attribute_id UUID REFERENCES table_attributes(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_relationships ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Users can view their own boards" ON boards
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own boards" ON boards
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own boards" ON boards
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own boards" ON boards
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can view tables in their boards" ON schema_tables
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = schema_tables.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create tables in their boards" ON schema_tables
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = schema_tables.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update tables in their boards" ON schema_tables
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = schema_tables.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete tables in their boards" ON schema_tables
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = schema_tables.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can view attributes in their tables" ON table_attributes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM schema_tables st
      JOIN boards b ON b.id = st.board_id
      WHERE st.id = table_attributes.table_id 
      AND b.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create attributes in their tables" ON table_attributes
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM schema_tables st
      JOIN boards b ON b.id = st.board_id
      WHERE st.id = table_attributes.table_id 
      AND b.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update attributes in their tables" ON table_attributes
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM schema_tables st
      JOIN boards b ON b.id = st.board_id
      WHERE st.id = table_attributes.table_id 
      AND b.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete attributes in their tables" ON table_attributes
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM schema_tables st
      JOIN boards b ON b.id = st.board_id
      WHERE st.id = table_attributes.table_id 
      AND b.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can view relationships in their boards" ON table_relationships
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = table_relationships.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create relationships in their boards" ON table_relationships
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = table_relationships.board_id 
      AND boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete relationships in their boards" ON table_relationships
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM boards 
      WHERE boards.id = table_relationships.board_id 
      AND boards.user_id = auth.uid()
    )
  );
