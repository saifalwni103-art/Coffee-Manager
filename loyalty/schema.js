// Loyalty module - Phase 1 foundation

/**
 * Customer data shape (prepared in localStorage; no UI/registration logic in Phase 1).
 */
export const CUSTOMER_FIELDS = [
  'customerId',
  'firstName',
  'lastName',
  'phoneNumber',
  'email',
  'password', // stored securely (see storage adapter; Phase 1 only sets/accepts value)
  'qrCode',
  'coffeeCount',
  'rewardTarget',
  'lastScan',
  'accountStatus',
  'createdDate'
];

export function getLoyaltyCustomerTemplate() {
  return {
    customerId: '',
    firstName: '',
    lastName: '',
    phoneNumber: '',
    email: '',
    password: '',
    qrCode: '',
    coffeeCount: 0,
    rewardTarget: 0,
    lastScan: '',
    accountStatus: 'active',
    createdDate: ''
  };
}

