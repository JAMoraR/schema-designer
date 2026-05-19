-- Create boards table
CREATE TABLE IF NOT EXISTS boards (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create schema_tables table
CREATE TABLE IF NOT EXISTS schema_tables (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  board_id UUID REFERENCES boards(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  position_x INTEGER DEFAULT 0,
  position_y INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create table_attributes table
CREATE TABLE IF NOT EXISTS table_attributes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  table_id UUID REFERENCES schema_tables(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  data_type TEXT NOT NULL DEFAULT 'VARCHAR(255)',
  is_primary_key BOOLEAN DEFAULT FALSE,
  is_foreign_key BOOLEAN DEFAULT FALSE,
  foreign_key_target UUID REFERENCES table_attributes(id) ON DELETE SET NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create table_relationships table
CREATE TABLE IF NOT EXISTS table_relationships (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  board_id UUID REFERENCES boards(id) ON DELETE CASCADE NOT NULL,
  source_attribute_id UUID REFERENCES table_attributes(id) ON DELETE CASCADE NOT NULL,
  target_attribute_id UUID REFERENCES table_attributes(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Crear índices para mejor rendimiento
CREATE INDEX IF NOT EXISTS idx_boards_user_id ON boards(user_id);
CREATE INDEX IF NOT EXISTS idx_schema_tables_board_id ON schema_tables(board_id);
CREATE INDEX IF NOT EXISTS idx_table_attributes_table_id ON table_attributes(table_id);
CREATE INDEX IF NOT EXISTS idx_table_attributes_foreign_key_target ON table_attributes(foreign_key_target);
CREATE INDEX IF NOT EXISTS idx_table_relationships_board_id ON table_relationships(board_id);

-- Enable Row Level Security
ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_relationships ENABLE ROW LEVEL SECURITY;

-- Crear función para actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Crear triggers para updated_at
CREATE TRIGGER update_boards_updated_at BEFORE UPDATE ON boards
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_schema_tables_updated_at BEFORE UPDATE ON schema_tables
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_table_attributes_updated_at BEFORE UPDATE ON table_attributes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- RLS Policies para boards
CREATE POLICY "Users can view their own boards" ON boards
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own boards" ON boards
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own boards" ON boards
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own boards" ON boards
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies para schema_tables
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

-- RLS Policies para table_attributes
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

-- RLS Policies para table_relationships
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