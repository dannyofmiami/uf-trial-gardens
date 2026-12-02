// Staging is built with NEXT_PUBLIC_ADMIN_OFF=1: it runs on sample data, so edits made there
// would never reach the live site. Its /admin only points to the live one.
export const ADMIN_OFF = process.env.NEXT_PUBLIC_ADMIN_OFF === '1';
export const LIVE_ADMIN = 'https://trialgardens.ifas.ufl.edu/admin/';
