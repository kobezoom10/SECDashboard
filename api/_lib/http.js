// Small helpers shared by the serverless functions.
export function requirePost(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return false;
  }
  return true;
}

export function requireEnv(res, name) {
  const v = process.env[name];
  if (!v) {
    console.error(`${name} is not set in the Vercel project's environment variables.`);
    res.status(500).json({ error: "Server is not configured for this feature yet." });
    return null;
  }
  return v;
}
