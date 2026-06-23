import { supabase } from "./supabase"

export const EXEC_SQL_SETUP = `CREATE OR REPLACE FUNCTION exec_sql(sql_text text)
RETURNS SETOF json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY EXECUTE sql_text;
END;
$$;

GRANT EXECUTE ON FUNCTION exec_sql TO anon;
GRANT EXECUTE ON FUNCTION exec_sql TO authenticated;`

export async function executeSQL(sql: string): Promise<{ data: any[] | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("exec_sql", { sql_text: sql })

    if (error) {
      if (
        error.message?.toLowerCase().includes("function") &&
        (error.message?.toLowerCase().includes("not found") || error.message?.toLowerCase().includes("does not exist"))
      ) {
        return {
          data: null,
          error: `La función exec_sql no existe en la base de datos. Debes crearla ejecutando el siguiente SQL en el Editor SQL de Supabase:\n\n${EXEC_SQL_SETUP}`,
        }
      }
      return { data: null, error: error.message }
    }

    return { data: data as any[] | null, error: null }
  } catch (err: any) {
    return { data: null, error: err?.message || "Error al ejecutar la consulta" }
  }
}
