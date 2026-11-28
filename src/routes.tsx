import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { SkeletonRows, ErrorBoundary } from '@/components/ui'
import { LoginPage } from '@/features/auth/LoginPage'
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage'
import { MfaPage } from '@/features/auth/MfaPage'
import { RequirePortal, RequireStaff } from '@/features/auth/guards'

// Code-split every feature screen.
function page<T extends object>(loader: () => Promise<T>, name: keyof T & string) {
  const C = lazy(() => loader().then((m) => ({ default: (m as Record<string, unknown>)[name] as ComponentType })))
  return <C />
}
const S = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary>
    <Suspense fallback={<SkeletonRows rows={8} />}>{children}</Suspense>
  </ErrorBoundary>
)

const dashboard = () => import('@/features/dashboard/DashboardPage')
const approvals = () => import('@/features/approvals/ApprovalsPage')
const pos = () => import('@/features/pos/PosPage')
const tills = () => import('@/features/pos/TillsPage')
const sales = () => import('@/features/sales/salesDocs')
const salesEditor = () => import('@/features/sales/SalesDocEditor')
const orders = () => import('@/features/sales/OnlineOrders')
const customers = () => import('@/features/customers/CustomersPage')
const customerCard = () => import('@/features/customers/CustomerCard')
const payments = () => import('@/features/payments/PaymentsPages')
const receipt = () => import('@/features/payments/ReceiptEditor')
const cheques = () => import('@/features/cheques/ChequesPage')
const products = () => import('@/features/products/ProductsPage')
const productCard = () => import('@/features/products/ProductCard')
const pricing = () => import('@/features/pricing/PriceListManager')
const inventory = () => import('@/features/inventory/InventoryPages')
const stockDocs = () => import('@/features/inventory/stockDocs')
const counts = () => import('@/features/inventory/StockCountPage')
const vendors = () => import('@/features/vendors/VendorsPage')
const purchasing = () => import('@/features/purchasing/purchasingDocs')
const finance = () => import('@/features/finance/FinancePages')
const financeDocs = () => import('@/features/finance/financeDocs')
const bankRec = () => import('@/features/finance/BankReconciliation')
const opening = () => import('@/features/finance/OpeningBalances')
const taxes = () => import('@/features/taxes/TaxesPage')
const fleet = () => import('@/features/fleet/FleetPages')
const fleetDocs = () => import('@/features/fleet/fleetDocs')
const hr = () => import('@/features/hr/HrPages')
const attendance = () => import('@/features/attendance/AttendancePages')
const crm = () => import('@/features/crm/CrmPages')
const tickets = () => import('@/features/tickets/TicketsPages')
const sms = () => import('@/features/sms/SmsPages')
const reports = () => import('@/features/reports/ReportsPages')
const settings = () => import('@/features/settings/SettingsPage')
const onboarding = () => import('@/features/settings/OnboardingWizard')
const admin = () => import('@/features/import-export/AdminPages')
const portal = () => import('@/features/portal/PortalPages')
const shop = () => import('@/features/shop/ShopPages')
const driver = () => import('@/features/driver/DriverPages')
const staff = () => import('@/features/staff/StaffPages')

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/app" replace /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  { path: '/mfa', element: <MfaPage /> },
  {
    path: '/app',
    element: <RequireStaff><AppShell /></RequireStaff>,
    children: [
      { index: true, element: page(dashboard, 'DashboardPage') },
      { path: 'approvals', element: page(approvals, 'ApprovalsPage') },
      { path: 'approvals/:id', element: page(approvals, 'ApprovalsPage') },
      { path: 'notifications', element: page(approvals, 'NotificationsPage') },
      { path: 'pos', element: page(pos, 'PosPage') },
      { path: 'pos/tills', element: page(tills, 'TillsPage') },
      { path: 'sales/invoices', element: page(sales, 'InvoiceList') },
      { path: 'sales/invoices/:id', element: page(salesEditor, 'InvoiceEditor') },
      { path: 'sales/proformas', element: page(sales, 'ProformaList') },
      { path: 'sales/proformas/:id', element: page(salesEditor, 'ProformaEditor') },
      { path: 'sales/credit-notes', element: page(sales, 'CreditNoteList') },
      { path: 'sales/credit-notes/:id', element: page(sales, 'CreditNoteEditor') },
      { path: 'sales/delivery-notes', element: page(sales, 'DeliveryNotesPage') },
      { path: 'sales/online-orders', element: page(orders, 'OnlineOrdersPage') },
      { path: 'sales/online-orders/:id', element: page(orders, 'OnlineOrderDetail') },
      { path: 'customers', element: page(customers, 'CustomersPage') },
      { path: 'customers/new', element: page(customers, 'CustomerEdit') },
      { path: 'customers/:id', element: page(customerCard, 'CustomerCard') },
      { path: 'customers/:id/edit', element: page(customers, 'CustomerEdit') },
      { path: 'payments/receipts', element: page(payments, 'ReceiptList') },
      { path: 'payments/receipts/:id', element: page(receipt, 'ReceiptEditor') },
      { path: 'payments/advances', element: page(payments, 'AdvancesPage') },
      { path: 'payments/hubtel', element: page(payments, 'HubtelPage') },
      { path: 'cheques', element: page(cheques, 'ChequesPage') },
      { path: 'cheques/:id', element: page(cheques, 'ChequeDetail') },
      { path: 'products', element: page(products, 'ProductsPage') },
      { path: 'products/:id', element: page(productCard, 'ProductCard') },
      { path: 'pricing', element: page(pricing, 'PriceListManager') },
      { path: 'inventory/stock', element: page(inventory, 'StockOnHandPage') },
      { path: 'inventory/ledger', element: page(inventory, 'ProductJournalPage') },
      { path: 'inventory/serials', element: page(inventory, 'SerialsPage') },
      { path: 'inventory/locations', element: page(inventory, 'LocationsPage') },
      { path: 'inventory/documents', element: page(stockDocs, 'StockDocList') },
      { path: 'inventory/documents/:id', element: page(stockDocs, 'StockDocEditor') },
      { path: 'inventory/transfers', element: page(stockDocs, 'TransferList') },
      { path: 'inventory/transfers/:id', element: page(stockDocs, 'TransferEditor') },
      { path: 'inventory/counts', element: page(counts, 'StockCountList') },
      { path: 'inventory/counts/:id', element: page(counts, 'StockCountPage') },
      { path: 'vendors', element: page(vendors, 'VendorsPage') },
      { path: 'vendors/:id', element: page(vendors, 'VendorCard') },
      { path: 'purchasing/requisitions', element: page(purchasing, 'RequisitionList') },
      { path: 'purchasing/requisitions/:id', element: page(purchasing, 'RequisitionEditor') },
      { path: 'purchasing/orders', element: page(purchasing, 'PoList') },
      { path: 'purchasing/orders/:id', element: page(purchasing, 'PoEditor') },
      { path: 'purchasing/grns', element: page(purchasing, 'GrnList') },
      { path: 'purchasing/grns/:id', element: page(purchasing, 'GrnEditor') },
      { path: 'purchasing/landed-costs', element: page(purchasing, 'LandedCostList') },
      { path: 'purchasing/landed-costs/:id', element: page(purchasing, 'LandedCostEditor') },
      { path: 'purchasing/bills', element: page(purchasing, 'BillList') },
      { path: 'purchasing/bills/:id', element: page(purchasing, 'BillEditor') },
      { path: 'purchasing/payments', element: page(purchasing, 'VendorPaymentList') },
      { path: 'purchasing/payments/:id', element: page(purchasing, 'VendorPaymentEditor') },
      { path: 'purchasing/debit-notes', element: page(purchasing, 'DebitNoteList') },
      { path: 'purchasing/debit-notes/:id', element: page(purchasing, 'DebitNoteEditor') },
      { path: 'purchasing/issued-cheques', element: page(purchasing, 'IssuedChequesPage') },
      { path: 'finance/accounts', element: page(finance, 'AccountsPage') },
      { path: 'finance/journals', element: page(financeDocs, 'JournalList') },
      { path: 'finance/journals/:id', element: page(financeDocs, 'JournalEditor') },
      { path: 'finance/recurring', element: page(finance, 'RecurringJournalsPage') },
      { path: 'finance/expenses', element: page(financeDocs, 'ExpenseList') },
      { path: 'finance/expenses/:id', element: page(financeDocs, 'ExpenseEditor') },
      { path: 'finance/petty-cash', element: page(finance, 'PettyCashPage') },
      { path: 'finance/bank-accounts', element: page(finance, 'BankAccountsPage') },
      { path: 'finance/account-transfers', element: page(financeDocs, 'AccountTransferList') },
      { path: 'finance/account-transfers/:id', element: page(financeDocs, 'AccountTransferEditor') },
      { path: 'finance/bank-reconciliation', element: page(bankRec, 'BankReconciliationPage') },
      { path: 'finance/budgets', element: page(finance, 'BudgetsPage') },
      { path: 'finance/periods', element: page(finance, 'PeriodsPage') },
      { path: 'finance/opening-balances', element: page(opening, 'OpeningBalancesPage') },
      { path: 'finance/taxes', element: page(taxes, 'TaxesPage') },
      { path: 'fleet', element: page(fleet, 'FleetDashboard') },
      { path: 'fleet/jobs', element: page(fleetDocs, 'JobList') },
      { path: 'fleet/jobs/:id', element: page(fleetDocs, 'JobEditor') },
      { path: 'fleet/vehicles', element: page(fleet, 'VehiclesPage') },
      { path: 'fleet/vehicles/:id', element: page(fleet, 'VehicleCard') },
      { path: 'fleet/drivers', element: page(fleet, 'DriversPage') },
      { path: 'fleet/drivers/:id', element: page(fleet, 'DriversPage') },
      { path: 'fleet/rate-cards', element: page(fleet, 'RateCardsPage') },
      { path: 'fleet/payouts', element: page(fleet, 'PayoutsPage') },
      { path: 'fleet/payouts/:id', element: page(fleet, 'PayoutDetail') },
      { path: 'fleet/fuel', element: page(fleet, 'FuelPage') },
      { path: 'fleet/maintenance', element: page(fleet, 'MaintenancePage') },
      { path: 'fleet/work-orders/:id', element: page(fleetDocs, 'WorkOrderEditor') },
      { path: 'hr/employees', element: page(hr, 'EmployeesPage') },
      { path: 'hr/employees/:id', element: page(hr, 'EmployeeCard') },
      { path: 'hr/leave', element: page(hr, 'LeavePage') },
      { path: 'hr/shifts', element: page(hr, 'ShiftsPage') },
      { path: 'hr/holidays', element: page(hr, 'HolidaysPage') },
      { path: 'hr/attendance', element: page(attendance, 'AttendanceLogsPage') },
      { path: 'hr/attendance/monthly', element: page(attendance, 'MonthlyAttendancePage') },
      { path: 'hr/kiosk', element: page(attendance, 'KioskPage') },
      { path: 'crm', element: page(crm, 'PipelineBoard') },
      { path: 'crm/leads', element: page(crm, 'LeadsPage') },
      { path: 'crm/leads/:id', element: page(crm, 'PipelineBoard') },
      { path: 'tickets', element: page(tickets, 'TicketsPage') },
      { path: 'tickets/:id', element: page(tickets, 'TicketDetail') },
      { path: 'sms', element: page(sms, 'SmsLogPage') },
      { path: 'sms/campaigns', element: page(sms, 'CampaignsPage') },
      { path: 'sms/templates', element: page(sms, 'TemplatesPage') },
      { path: 'sms/surveys', element: page(sms, 'SurveysPage') },
      { path: 'reports', element: page(reports, 'ReportLibrary') },
      { path: 'reports/:key', element: page(reports, 'ReportRunner') },
      { path: 'settings', element: page(settings, 'SettingsPage') },
      { path: 'settings/onboarding', element: page(onboarding, 'OnboardingWizard') },
      { path: 'import', element: page(admin, 'ImportExportPage') },
      { path: 'audit', element: page(admin, 'AuditLogPage') },
      { path: 'data-health', element: page(admin, 'DataHealthPage') },
      { path: '*', element: page(dashboard, 'NotFound') },
    ],
  },
  // customer portal
  { path: '/portal/login', element: <S>{page(portal, 'PortalLogin')}</S> },
  { path: '/portal/pay/:token', element: <S>{page(portal, 'PublicPayPage')}</S> },
  {
    path: '/portal',
    element: <RequirePortal kind="customer" loginPath="/portal/login"><S>{page(portal, 'PortalLayout')}</S></RequirePortal>,
    children: [
      { index: true, element: page(portal, 'PortalHome') },
      { path: 'invoices', element: page(portal, 'PortalInvoices') },
      { path: 'invoices/:id', element: page(portal, 'PortalInvoiceDetail') },
      { path: 'payments', element: page(portal, 'PortalPayments') },
      { path: 'statement', element: page(portal, 'PortalStatement') },
      { path: 'proformas', element: page(portal, 'PortalProformas') },
      { path: 'tickets', element: page(portal, 'PortalTickets') },
      { path: 'tickets/:id', element: page(portal, 'PortalTicketDetail') },
      { path: 'surveys', element: page(portal, 'PortalSurveys') },
      { path: 'profile', element: page(portal, 'PortalProfile') },
    ],
  },
  // public online store
  {
    path: '/shop',
    element: <S>{page(shop, 'ShopLayout')}</S>,
    children: [
      { index: true, element: page(shop, 'ShopCatalog') },
      { path: 'product/:id', element: page(shop, 'ShopProduct') },
      { path: 'cart', element: page(shop, 'ShopCart') },
      { path: 'checkout', element: page(shop, 'ShopCheckout') },
      { path: 'orders', element: page(shop, 'ShopOrders') },
    ],
  },
  // driver portal (the waybill link works before login)
  { path: '/driver/login', element: <S>{page(driver, 'DriverLogin')}</S> },
  { path: '/driver/w/:token', element: <S>{page(driver, 'WaybillTokenPage')}</S> },
  {
    path: '/driver',
    element: <RequirePortal kind="driver" loginPath="/driver/login"><S>{page(driver, 'DriverLayout')}</S></RequirePortal>,
    children: [
      { index: true, element: page(driver, 'DriverJobs') },
      { path: 'jobs/:id', element: page(driver, 'DriverJob') },
      { path: 'earnings', element: page(driver, 'DriverEarnings') },
      { path: 'vehicle', element: page(driver, 'DriverVehicle') },
    ],
  },
  // staff portal
  { path: '/staff/login', element: <S>{page(staff, 'StaffLogin')}</S> },
  {
    path: '/staff',
    element: <RequirePortal kind="employee" loginPath="/staff/login"><S>{page(staff, 'StaffLayout')}</S></RequirePortal>,
    children: [
      { index: true, element: page(staff, 'StaffCheckIn') },
      { path: 'history', element: page(staff, 'StaffHistory') },
      { path: 'leave', element: page(staff, 'StaffLeave') },
      { path: 'documents', element: page(staff, 'StaffDocuments') },
    ],
  },
  { path: '/s/:token', element: <S>{page(portal, 'PublicSurveyPage')}</S> },
  { path: '*', element: <Navigate to="/app" replace /> },
])
