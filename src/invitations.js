// Invitation hashes travel in the fragment, never a request URL or referrer.
// Clear the browser history entry before making any asynchronous request.
export function takeInvitation(location, history) {
 const hash = new URLSearchParams(location.hash.slice(1));
 if (!hash.has('invite_token')) return null;
 history.replaceState(null, '', location.pathname + location.search);
 const tokens = hash.getAll('invite_token');
 if (tokens.length !== 1 || !/^[a-zA-Z0-9_-]{20,256}$/.test(tokens[0])) {
  return {error:'This invitation is invalid. Request a sign-in link below.'};
 }
 return {token:tokens[0]};
}

export async function verifyInvitation(auth, invitation) {
 if (!invitation) return null;
 if (invitation.error) return invitation.error;
 try {
  const {error} = await auth.verifyOtp({token_hash:invitation.token,type:'invite'});
  return error ? 'This invitation has expired or has already been used. Request a sign-in link below.' : null;
 } catch {
  return 'Your invitation could not be verified. Request a sign-in link below.';
 }
}
