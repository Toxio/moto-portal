-- Run with psql against the local server's maintenance database (postgres).
-- New databases belong to the connected role, which needs CREATEDB.
\set ON_ERROR_STOP on
SELECT format('CREATE DATABASE %I', name)
FROM (VALUES ('la_moto'), ('la_moto_test')) AS wanted(name)
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = wanted.name)
\gexec
