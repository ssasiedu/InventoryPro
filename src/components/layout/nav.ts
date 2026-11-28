import type { LucideIcon } from 'lucide-react'
import {
  BarChart3, Banknote, Boxes, Building2, CheckSquare, ClipboardList, Contact, FileText, Gauge, HeartPulse, LayoutDashboard, LifeBuoy,
  MessageSquare, Package, Settings, ShoppingCart, Truck, Users, Wallet, Store,
} from 'lucide-react'
import { t } from '@/lib/i18n'

export interface NavItem {
  label: string
  to: string
  perms?: string[] // any of
}
export interface NavSection {
  label: string
  icon: LucideIcon
  items: NavItem[]
}

export const NAV: NavSection[] = [
  { label: t('nav.dashboard'), icon: LayoutDashboard, items: [{ label: t('nav.dashboard'), to: '/app', perms: ['dashboard.view'] }, { label: t('nav.approvals'), to: '/app/approvals' }, { label: t('nav.notifications'), to: '/app/notifications' }] },
  { label: t('nav.pos'), icon: Store, items: [{ label: t('nav.pos'), to: '/app/pos', perms: ['pos.use'] }, { label: t('nav.tills'), to: '/app/pos/tills', perms: ['pos.use'] }] },
  { label: t('nav.sales'), icon: ShoppingCart, items: [
    { label: t('nav.invoices'), to: '/app/sales/invoices', perms: ['sales.view'] },
    { label: t('nav.proformas'), to: '/app/sales/proformas', perms: ['sales.view'] },
    { label: t('nav.creditNotes'), to: '/app/sales/credit-notes', perms: ['sales.view'] },
    { label: t('nav.onlineOrders'), to: '/app/sales/online-orders', perms: ['sales.online_orders', 'sales.view'] },
    { label: t('nav.deliveryNotes'), to: '/app/sales/delivery-notes', perms: ['sales.view'] },
  ] },
  { label: t('nav.customers'), icon: Contact, items: [{ label: t('nav.customers'), to: '/app/customers', perms: ['customers.view'] }] },
  { label: t('nav.payments'), icon: Wallet, items: [
    { label: t('nav.receipts'), to: '/app/payments/receipts', perms: ['payments.view'] },
    { label: t('nav.cheques'), to: '/app/cheques', perms: ['payments.view'] },
    { label: t('nav.advances'), to: '/app/payments/advances', perms: ['payments.view'] },
    { label: t('nav.hubtel'), to: '/app/payments/hubtel', perms: ['payments.view'] },
  ] },
  { label: t('nav.inventory'), icon: Boxes, items: [
    { label: t('nav.products'), to: '/app/products', perms: ['products.view'] },
    { label: t('nav.pricing'), to: '/app/pricing', perms: ['pricing.view'] },
    { label: t('nav.stockOnHand'), to: '/app/inventory/stock', perms: ['inventory.view'] },
    { label: t('nav.stockDocs'), to: '/app/inventory/documents', perms: ['inventory.view'] },
    { label: t('nav.transfers'), to: '/app/inventory/transfers', perms: ['inventory.view'] },
    { label: t('nav.counts'), to: '/app/inventory/counts', perms: ['inventory.count'] },
    { label: t('nav.productJournal'), to: '/app/inventory/ledger', perms: ['inventory.view'] },
    { label: t('nav.serials'), to: '/app/inventory/serials', perms: ['inventory.serial.view', 'sales.view'] },
    { label: t('nav.warehouses'), to: '/app/inventory/locations', perms: ['inventory.view'] },
  ] },
  { label: t('nav.purchasing'), icon: Package, items: [
    { label: t('nav.vendors'), to: '/app/vendors', perms: ['vendors.view'] },
    { label: t('nav.requisitions'), to: '/app/purchasing/requisitions', perms: ['purchasing.view'] },
    { label: t('nav.purchaseOrders'), to: '/app/purchasing/orders', perms: ['purchasing.view'] },
    { label: t('nav.grns'), to: '/app/purchasing/grns', perms: ['purchasing.view'] },
    { label: t('nav.landedCosts'), to: '/app/purchasing/landed-costs', perms: ['purchasing.view'] },
    { label: t('nav.bills'), to: '/app/purchasing/bills', perms: ['purchasing.view'] },
    { label: t('nav.vendorPayments'), to: '/app/purchasing/payments', perms: ['purchasing.view'] },
    { label: t('nav.debitNotes'), to: '/app/purchasing/debit-notes', perms: ['purchasing.view'] },
    { label: t('nav.issuedCheques'), to: '/app/purchasing/issued-cheques', perms: ['purchasing.view'] },
  ] },
  { label: t('nav.finance'), icon: Banknote, items: [
    { label: t('nav.accounts'), to: '/app/finance/accounts', perms: ['finance.view'] },
    { label: t('nav.journals'), to: '/app/finance/journals', perms: ['finance.view'] },
    { label: t('nav.recurring'), to: '/app/finance/recurring', perms: ['finance.view'] },
    { label: t('nav.expenses'), to: '/app/finance/expenses', perms: ['expenses.view'] },
    { label: t('nav.pettyCash'), to: '/app/finance/petty-cash', perms: ['expenses.view'] },
    { label: t('nav.bankAccounts'), to: '/app/finance/bank-accounts', perms: ['finance.view'] },
    { label: t('nav.transfersBank'), to: '/app/finance/account-transfers', perms: ['finance.view'] },
    { label: t('nav.bankRec'), to: '/app/finance/bank-reconciliation', perms: ['finance.bank_rec'] },
    { label: t('nav.budgets'), to: '/app/finance/budgets', perms: ['finance.view'] },
    { label: t('nav.periods'), to: '/app/finance/periods', perms: ['finance.view'] },
    { label: t('nav.openingBalances'), to: '/app/finance/opening-balances', perms: ['finance.post'] },
    { label: t('nav.taxes'), to: '/app/finance/taxes', perms: ['taxes.view'] },
  ] },
  { label: t('nav.fleet'), icon: Truck, items: [
    { label: t('nav.fleetDashboard'), to: '/app/fleet', perms: ['fleet.view'] },
    { label: t('nav.jobs'), to: '/app/fleet/jobs', perms: ['fleet.view'] },
    { label: t('nav.vehicles'), to: '/app/fleet/vehicles', perms: ['fleet.view'] },
    { label: t('nav.drivers'), to: '/app/fleet/drivers', perms: ['fleet.view'] },
    { label: t('nav.rateCards'), to: '/app/fleet/rate-cards', perms: ['fleet.view'] },
    { label: t('nav.payouts'), to: '/app/fleet/payouts', perms: ['fleet.view'] },
    { label: t('nav.fuel'), to: '/app/fleet/fuel', perms: ['fleet.view'] },
    { label: t('nav.maintenance'), to: '/app/fleet/maintenance', perms: ['fleet.view'] },
  ] },
  { label: t('nav.hr'), icon: Users, items: [
    { label: t('nav.employees'), to: '/app/hr/employees', perms: ['hr.view'] },
    { label: t('nav.attendance'), to: '/app/hr/attendance', perms: ['hr.view'] },
    { label: t('nav.monthlyAttendance'), to: '/app/hr/attendance/monthly', perms: ['hr.view'] },
    { label: t('nav.leave'), to: '/app/hr/leave', perms: ['hr.view'] },
    { label: t('nav.shifts'), to: '/app/hr/shifts', perms: ['hr.view'] },
    { label: t('nav.holidays'), to: '/app/hr/holidays', perms: ['hr.view'] },
    { label: t('nav.kiosk'), to: '/app/hr/kiosk', perms: ['hr.kiosk'] },
  ] },
  { label: t('nav.crm'), icon: ClipboardList, items: [
    { label: t('nav.pipeline'), to: '/app/crm', perms: ['crm.view'] },
    { label: t('nav.leads'), to: '/app/crm/leads', perms: ['crm.view'] },
  ] },
  { label: t('nav.tickets'), icon: LifeBuoy, items: [{ label: t('nav.tickets'), to: '/app/tickets', perms: ['tickets.view'] }] },
  { label: t('nav.sms'), icon: MessageSquare, items: [
    { label: t('nav.smsLog'), to: '/app/sms', perms: ['sms.view'] },
    { label: t('nav.campaigns'), to: '/app/sms/campaigns', perms: ['sms.campaigns'] },
    { label: t('nav.templates'), to: '/app/sms/templates', perms: ['sms.view'] },
    { label: t('nav.surveys'), to: '/app/sms/surveys', perms: ['crm.view'] },
  ] },
  { label: t('nav.reports'), icon: BarChart3, items: [{ label: t('nav.reports'), to: '/app/reports', perms: ['reports.view'] }] },
  { label: t('nav.settings'), icon: Settings, items: [
    { label: t('nav.settings'), to: '/app/settings', perms: ['settings.view', 'branding.edit', 'users.manage', 'roles.manage'] },
    { label: t('nav.importExport'), to: '/app/import', perms: ['import.run', 'export.run', 'backup.export'] },
    { label: t('nav.audit'), to: '/app/audit', perms: ['audit.view'] },
    { label: t('nav.dataHealth'), to: '/app/data-health', perms: ['finance.view'] },
  ] },
]

export const SECTION_ICONS = { Building2, CheckSquare, FileText, Gauge, HeartPulse }
