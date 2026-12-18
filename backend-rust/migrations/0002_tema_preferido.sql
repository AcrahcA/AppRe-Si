-- Tema visual elegido por el alumno (equivale a la migración 20261218000000_AgregarTemaPreferido de EF Core).
ALTER TABLE "Estudiantes" ADD COLUMN IF NOT EXISTS "TemaPreferido" text;
