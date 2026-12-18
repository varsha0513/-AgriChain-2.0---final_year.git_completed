export const FARMER_DESTINATION = {
  STORE: 'store',
  DASHBOARD: 'dashboard',
};

export const getPostAuthPath = (role, farmerDestination) => {
  if (role === 'Farmer') {
    return farmerDestination === FARMER_DESTINATION.DASHBOARD
      ? '/dashboard/farmer'
      : '/store';
  }

  if (role === 'Financier') {
    return '/finance';
  }

  return `/dashboard/${role.toLowerCase()}`;
};
