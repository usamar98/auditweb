export function sandboxCredentials() {
  const {
    VERCEL_TOKEN: token,
    VERCEL_TEAM_ID: teamId,
    VERCEL_PROJECT_ID: projectId,
  } = process.env;
  if (token && teamId && projectId) return { token, teamId, projectId };
  return {};
}
