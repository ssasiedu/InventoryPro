/** English UI strings. Add another language by copying this file (e.g. tw.ts for Twi) and registering it in i18n/index.ts. */
export const en = {
  app: { name: 'InventoryPro', loading: 'Loading…', offline: 'You are offline', online: 'Back online', allBranches: 'All branches (consolidated)' },
  actions: {
    save: 'Save', saveDraft: 'Save draft', validate: 'Validate', post: 'Post', print: 'Print', more: 'More', cancel: 'Cancel', close: 'Close',
    delete: 'Delete', edit: 'Edit', new: 'New', add: 'Add', remove: 'Remove', search: 'Search', export: 'Export', import: 'Import', filter: 'Filter',
    reverse: 'Reverse', approve: 'Approve', reject: 'Reject', send: 'Send', sendSms: 'Send SMS', back: 'Back', next: 'Next', confirm: 'Confirm',
    refresh: 'Refresh', columns: 'Columns', clear: 'Clear', download: 'Download', upload: 'Upload', signOut: 'Sign out', pay: 'Pay', payPost: 'Pay & Post',
    hold: 'Hold', resume: 'Resume', dispatch: 'Dispatch', accept: 'Accept', receive: 'Receive', convert: 'Convert', assign: 'Assign', verify: 'Verify',
  },
  status: {
    draft: 'Draft', validated: 'Validated', posted: 'Posted', cancelled: 'Cancelled', pending: 'Pending', approved: 'Approved', rejected: 'Rejected',
    received: 'Received', deposited: 'Deposited', cleared: 'Cleared', bounced: 'Bounced', replaced: 'Replaced', dispatched: 'Dispatched',
    partially_received: 'Partly received', open: 'Open', closed: 'Closed', in_progress: 'In progress', awaiting_customer: 'Awaiting customer',
    resolved: 'Resolved', new: 'New', accepted: 'Accepted', picking: 'Picking', ready: 'Ready', out_for_delivery: 'Out for delivery', completed: 'Completed',
    assigned: 'Assigned', in_transit: 'In transit', delivered: 'Delivered', verified: 'Verified', on_road: 'On road', off_road: 'Off road',
    in_maintenance: 'In maintenance', available: 'Available', on_job: 'On job', sent: 'Sent', queued: 'Queued', failed: 'Failed', success: 'Success',
    issued: 'Issued', presented: 'Presented', returned: 'Returned', locked: 'Locked', soft_closed: 'Soft-closed',
  },
  nav: {
    dashboard: 'Dashboard', pos: 'POS', sales: 'Sales', proformas: 'Proformas', invoices: 'Invoices', creditNotes: 'Credit notes', onlineOrders: 'Online orders',
    deliveryNotes: 'Delivery notes', customers: 'Customers', payments: 'Payments', receipts: 'Receipts', cheques: 'Cheques', advances: 'Advances',
    hubtel: 'Hubtel transactions', tills: 'Till sessions', inventory: 'Inventory', products: 'Products', pricing: 'Price list manager',
    stockOnHand: 'Stock on hand', stockDocs: 'Stock adjustments', transfers: 'Transfers', counts: 'Stock counts', productJournal: 'Product journal',
    serials: 'Serial register', warehouses: 'Warehouses & bins', purchasing: 'Purchasing', vendors: 'Vendors', requisitions: 'Requisitions',
    purchaseOrders: 'Purchase orders', grns: 'Goods received', bills: 'Vendor bills', vendorPayments: 'Vendor payments', debitNotes: 'Debit notes',
    landedCosts: 'Landed costs', issuedCheques: 'Issued cheques', finance: 'Finance', accounts: 'Chart of accounts', journals: 'Journals',
    recurring: 'Recurring journals', expenses: 'Expenses', pettyCash: 'Petty cash', bankAccounts: 'Bank & MoMo accounts', transfersBank: 'Account transfers',
    bankRec: 'Bank reconciliation', periods: 'Fiscal periods', budgets: 'Budgets', openingBalances: 'Opening balances', taxes: 'Taxes', fleet: 'Fleet',
    fleetDashboard: 'Fleet dashboard', vehicles: 'Vehicles', drivers: 'Drivers', jobs: 'Job orders', rateCards: 'Rate cards', payouts: 'Driver payouts',
    fuel: 'Fuel', maintenance: 'Maintenance', hr: 'HR', employees: 'Employees', attendance: 'Attendance', monthlyAttendance: 'Monthly attendance',
    leave: 'Leave', shifts: 'Shifts', holidays: 'Holidays', kiosk: 'Check-in kiosk', crm: 'CRM', pipeline: 'Pipeline', leads: 'Leads', tickets: 'Tickets',
    sms: 'SMS', smsLog: 'SMS log', campaigns: 'Campaigns', templates: 'Templates', surveys: 'Surveys', reports: 'Reports', approvals: 'Approvals',
    settings: 'Settings', notifications: 'Notifications', audit: 'Audit trail', dataHealth: 'Data health', importExport: 'Import & export',
  },
  fields: {
    branch: 'Branch', customer: 'Customer', vendor: 'Vendor', product: 'Product', date: 'Date', dueDate: 'Due date', status: 'Status', amount: 'Amount',
    qty: 'Qty', unitPrice: 'Unit price', discount: 'Discount', total: 'Total', subtotal: 'Subtotal', taxable: 'Taxable amount', nhil: 'NHIL',
    getfund: 'GETFund', vat: 'VAT', grandTotal: 'Grand total', amountPaid: 'Amount paid', balanceDue: 'Balance due', notes: 'Notes', reference: 'Reference',
    bin: 'Bin', serial: 'Serial No.', available: 'Available', method: 'Method', phone: 'Phone', email: 'Email', name: 'Name', code: 'Code',
  },
}
export type Messages = typeof en
