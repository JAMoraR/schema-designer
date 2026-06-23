-- Create exec_sql function to allow executing arbitrary SQL from the client
-- This is used by the "Consultas" and "Datos" tabs in the schema designer

CREATE OR REPLACE FUNCTION exec_sql(sql_text text)
RETURNS SETOF json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY EXECUTE sql_text;
END;
$$;

-- Grant execute to anon and authenticated roles
GRANT EXECUTE ON FUNCTION exec_sql TO anon;
GRANT EXECUTE ON FUNCTION exec_sql TO authenticated;
