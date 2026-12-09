/**
 * Permission catalogue. Every permission string used anywhere in the system is declared here,
 * grouped by module, with the label shown in the role editor (docs/01-requirements.md §3,
 * docs/06-security.md §3).
 *
 * - Format: `<resource>.<action>` or `<resource>.<sub>.<action>`, lower case, `_` inside words.
 * - Add permissions; never rename or remove one (stored in `role_permissions`).
 * - `requires` lists permissions that make no sense without this one (e.g. editing needs
 *   viewing). Role sets are always closed under `requires` (see `withRequiredPermissions`).
 * - `sensitive` marks permissions that expose money, credentials or controls; the role editor
 *   highlights them.
 * - Modules of phases 6–7 add their groups in tasks 6.1 and 7.1.
 */
import { OWNER_ROLE, systemRoleDefinition, type Audience, type Role } from "./roles";

export interface PermissionDefinition {
  readonly key: string;
  readonly label: string;
  readonly sensitive?: boolean;
  readonly requires?: readonly string[];
}

export interface PermissionGroupDefinition {
  readonly key: string;
  readonly label: string;
  readonly audience: Audience;
  readonly permissions: readonly PermissionDefinition[];
}

export const PERMISSION_GROUPS = [
  {
    key: "org",
    label: "Organisation",
    audience: "staff",
    permissions: [
      { key: "business.view", label: "View the business profile" },
      {
        key: "business.update",
        label: "Edit the business profile and tax settings",
        sensitive: true,
        requires: ["business.view"],
      },
      { key: "branch.view", label: "View branches and regions" },
      {
        key: "branch.manage",
        label: "Create and edit branches and regions; activate and deactivate branches",
        sensitive: true,
        requires: ["branch.view"],
      },
      { key: "terminal.view", label: "View terminals (counters)" },
      {
        key: "terminal.manage",
        label: "Create, edit and deactivate terminals; issue registration codes",
        sensitive: true,
        requires: ["terminal.view"],
      },
      { key: "settings.view", label: "View settings" },
      {
        key: "settings.update",
        label: "Change settings",
        sensitive: true,
        requires: ["settings.view"],
      },
      {
        key: "number_series.manage",
        label: "Edit number series prefixes and starting numbers",
        sensitive: true,
        requires: ["settings.view"],
      },
      {
        key: "sync.review",
        label: "Review flags raised by offline sync",
        requires: ["terminal.view"],
      },
    ],
  },
  {
    key: "access",
    label: "Users and roles",
    audience: "staff",
    permissions: [
      { key: "user.view", label: "View users" },
      { key: "user.create", label: "Create users", requires: ["user.view"] },
      {
        key: "user.update",
        label: "Edit users, their roles and branches",
        requires: ["user.view"],
      },
      {
        key: "user.deactivate",
        label: "Deactivate and reactivate users",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.password.reset",
        label: "Reset other users' passwords",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.pin.reset",
        label: "Set and reset other users' PINs",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.sessions.manage",
        label: "View and end other users' sessions",
        sensitive: true,
        requires: ["user.view"],
      },
      { key: "role.view", label: "View roles and their permissions" },
      {
        key: "role.manage",
        label: "Create and edit roles and their permissions",
        sensitive: true,
        requires: ["role.view"],
      },
    ],
  },
  {
    key: "admin",
    label: "Audit and administration",
    audience: "staff",
    permissions: [
      { key: "audit.view", label: "View the audit log", sensitive: true },
      {
        key: "audit.verify",
        label: "Verify the audit log hash chain",
        requires: ["audit.view"],
      },
      { key: "data.export", label: "Export all master data", sensitive: true },
      { key: "system.health.view", label: "View system health and terminal sync status" },
      { key: "job.view", label: "View background jobs and their run log" },
      { key: "job.manage", label: "Retry and cancel background jobs", requires: ["job.view"] },
    ],
  },
  {
    key: "catalog",
    label: "Catalog",
    audience: "staff",
    permissions: [
      { key: "product.view", label: "View products and selling prices" },
      {
        key: "product.create",
        label: "Create products and variants",
        requires: ["product.view"],
      },
      {
        key: "product.update",
        label: "Edit products, variants, barcodes and packs",
        requires: ["product.view"],
      },
      {
        key: "product.price.update",
        label: "Change selling prices and schedule price changes",
        sensitive: true,
        requires: ["product.view"],
      },
      {
        key: "product.price.approve",
        label: "Approve or reject selling-price changes made by someone else (AUTH-16)",
        sensitive: true,
        requires: ["product.view"],
      },
      {
        key: "product.import",
        label: "Import products from CSV or XLSX",
        requires: ["product.create", "product.update"],
      },
      { key: "product.export", label: "Export products", requires: ["product.view"] },
      { key: "category.manage", label: "Manage categories", requires: ["product.view"] },
      { key: "brand.manage", label: "Manage brands", requires: ["product.view"] },
      { key: "unit.manage", label: "Manage units of measure", requires: ["product.view"] },
      { key: "label.print", label: "Print barcode and shelf labels", requires: ["product.view"] },
      { key: "cost.view", label: "See purchase cost, average cost and margin", sensitive: true },
    ],
  },
  {
    key: "pricing",
    label: "Promotions",
    audience: "staff",
    permissions: [
      { key: "promotion.view", label: "View promotions and coupons" },
      {
        key: "promotion.manage",
        label: "Create, edit and end promotions and price tiers",
        sensitive: true,
        requires: ["promotion.view"],
      },
      {
        key: "display.manage",
        label:
          "Schedule customer display and in-store screen ad playlists, register screens and read proof of play (CFD-09, ADS-01)",
        requires: ["promotion.view"],
      },
      {
        key: "signage.play",
        label:
          "Fetch an in-store screen's schedule and send its proof of play (a screen player, ADS-01)",
      },
      {
        key: "ad_booking.view",
        label: "See supplier ad bookings, sponsored products and their proof of play (ADS-01, 02)",
      },
      {
        key: "ad_booking.manage",
        label: "Draft, book and cancel supplier ads on screens and sponsored products (ADS-01)",
        sensitive: true,
        requires: ["ad_booking.view"],
      },
      {
        key: "ad_booking.bill",
        label: "Bill suppliers for their ads, with VAT, and cancel ad bills (ADS-02)",
        sensitive: true,
        requires: ["ad_booking.view"],
      },
      {
        key: "promotion_funder.manage",
        label: "Keep the register of banks and MFS providers that fund promotions (PRC-15)",
        sensitive: true,
        requires: ["promotion.view"],
      },
      {
        key: "funder_claim.manage",
        label: "Generate claims on promotion funders and record what they pay (PRC-15)",
        sensitive: true,
        requires: ["promotion.view"],
      },
      {
        key: "funder_claim.write_off",
        label: "Close a funder claim and write off what was not paid (PRC-15)",
        sensitive: true,
        requires: ["funder_claim.manage"],
      },
      { key: "coupon.manage", label: "Create and edit coupons", requires: ["promotion.view"] },
    ],
  },
  {
    key: "purchasing",
    label: "Suppliers and purchasing",
    audience: "staff",
    permissions: [
      { key: "supplier.view", label: "View suppliers" },
      {
        key: "supplier.manage",
        label: "Create and edit suppliers and their product lists",
        requires: ["supplier.view"],
      },
      {
        key: "supplier.portal.manage",
        label: "Manage supplier portal users and what they can see",
        sensitive: true,
        requires: ["supplier.view"],
      },
      {
        key: "supplier.edi.view",
        label: "See supplier EDI connections and the documents exchanged (SRM-12)",
        requires: ["supplier.view"],
      },
      {
        key: "supplier.edi.manage",
        label: "Set up supplier EDI connections, issue their keys and resend messages (SRM-12)",
        sensitive: true,
        requires: ["supplier.edi.view"],
      },
      { key: "po.view", label: "View purchase orders" },
      {
        key: "po.create",
        label: "Create and edit draft purchase orders",
        requires: ["po.view", "supplier.view"],
      },
      {
        key: "po.approve",
        label: "Approve purchase orders",
        sensitive: true,
        requires: ["po.view"],
      },
      {
        key: "otb.manage",
        label: "Set open-to-buy budgets (PUR-15)",
        sensitive: true,
        requires: ["po.view"],
      },
      {
        key: "otb.override",
        label: "Approve a purchase order past an open-to-buy budget (PUR-15)",
        sensitive: true,
        requires: ["po.approve"],
      },
      {
        key: "allocation.manage",
        label: "Plan and release allocations from a warehouse to branches (PUR-15)",
        sensitive: true,
        requires: ["po.view"],
      },
      { key: "po.cancel", label: "Cancel purchase orders", requires: ["po.view"] },
      {
        key: "po.share",
        label: "Share purchase orders with suppliers by link",
        requires: ["po.view"],
      },
      { key: "grn.view", label: "View goods receipts" },
      {
        key: "grn.create",
        label: "Create and edit draft goods receipts",
        requires: ["grn.view", "supplier.view"],
      },
      {
        key: "grn.post",
        label: "Post goods receipts to stock and the supplier ledger",
        sensitive: true,
        requires: ["grn.view"],
      },
      { key: "purchase_return.view", label: "View purchase returns" },
      {
        key: "purchase_return.create",
        label: "Create draft purchase returns",
        requires: ["purchase_return.view"],
      },
      {
        key: "purchase_return.post",
        label: "Post purchase returns",
        sensitive: true,
        requires: ["purchase_return.view"],
      },
    ],
  },
  {
    key: "inventory",
    label: "Inventory",
    audience: "staff",
    permissions: [
      { key: "stock.view", label: "View stock levels and stock cards" },
      { key: "stock.adjust", label: "Create stock adjustments", requires: ["stock.view"] },
      {
        key: "stock.adjust.approve",
        label: "Approve stock adjustments above the approval threshold",
        sensitive: true,
        requires: ["stock.view"],
      },
      { key: "stock.count", label: "Count stock on count sheets", requires: ["stock.view"] },
      {
        key: "stock.count.post",
        label: "Review and post stock counts",
        sensitive: true,
        requires: ["stock.view"],
      },
      {
        key: "stock.import",
        label: "Import opening stock",
        sensitive: true,
        requires: ["stock.view"],
      },
      {
        key: "stock.move",
        label: "Move stock between locations of a branch",
        requires: ["stock.view"],
      },
      {
        key: "stock.verify",
        label: "Check that stock levels match the stock ledger",
        requires: ["stock.view"],
      },
      {
        key: "location.manage",
        label: "Create and edit stock locations of a branch",
        sensitive: true,
        requires: ["stock.view"],
      },
      { key: "transfer.view", label: "View branch transfers" },
      { key: "transfer.create", label: "Request branch transfers", requires: ["transfer.view"] },
      { key: "transfer.dispatch", label: "Dispatch branch transfers", requires: ["transfer.view"] },
      { key: "transfer.receive", label: "Receive branch transfers", requires: ["transfer.view"] },
      {
        key: "repack.create",
        label: "Repack bulk stock into retail packs",
        requires: ["stock.view"],
      },
      {
        key: "destruction.create",
        label: "Record destruction of expired or unsafe goods",
        sensitive: true,
        requires: ["stock.view"],
      },
    ],
  },
  {
    key: "pos",
    label: "Point of sale",
    audience: "staff",
    permissions: [
      { key: "pos.access", label: "Sell at the POS: scan, take payment, hold and recall bills" },
      {
        key: "pos.discount",
        label: "Give manual discounts within the role's limit",
        requires: ["pos.access"],
      },
      {
        key: "drawer.no_sale",
        label: "Open the cash drawer without a sale",
        sensitive: true,
        requires: ["pos.access"],
      },
      {
        key: "shift.operate",
        label: "Open and close own shift; cash in, cash out and drops",
        requires: ["pos.access"],
      },
      { key: "shift.view", label: "View all shifts and X/Z reports" },
      {
        key: "shift.manage",
        label: "Review cash variances and close other cashiers' shifts",
        sensitive: true,
        requires: ["shift.view"],
      },
      { key: "sale.view", label: "View sales and invoices" },
      { key: "sale.reprint", label: "Reprint receipts" },
      { key: "sale.void", label: "Void sales", sensitive: true, requires: ["sale.view"] },
      {
        key: "sale.review",
        label: "Review flagged sales (offline uploads, price differences, negative stock)",
        requires: ["sale.view"],
      },
      {
        key: "sale.activity.view",
        label: "See bills cancelled before payment and lines removed at the counter",
        requires: ["sale.view"],
      },
      {
        key: "sale.return",
        label: "Process returns and exchanges",
        sensitive: true,
        requires: ["sale.view"],
      },
      {
        key: "override.discount",
        label: "Approve discounts above the cashier limit",
        sensitive: true,
      },
      { key: "override.price", label: "Approve price changes at the POS", sensitive: true },
      { key: "override.void", label: "Approve voids after payment", sensitive: true },
      {
        key: "override.return",
        label: "Approve returns outside the return window",
        sensitive: true,
      },
      {
        key: "override.credit_limit",
        label: "Approve over-limit or overdue credit sales",
        sensitive: true,
      },
      {
        key: "override.no_sale",
        label: "Approve opening the drawer without a sale",
        sensitive: true,
      },
    ],
  },
  {
    key: "customers",
    label: "Customers and loyalty",
    audience: "staff",
    permissions: [
      {
        key: "customer.view",
        label: "Find customers by phone, code or card (name and phone masked, points only)",
      },
      {
        key: "customer.view_details",
        label: "See customers' full details and purchase history, and search the customer list",
        sensitive: true,
        requires: ["customer.view"],
      },
      { key: "customer.create", label: "Create customers", requires: ["customer.view"] },
      { key: "customer.update", label: "Edit customers", requires: ["customer.view"] },
      {
        key: "customer.loyalty_enrol",
        label: "Enrol customers in the loyalty programme at the counter (with their consent)",
        requires: ["customer.view"],
      },
      {
        key: "customer.merge",
        label: "Merge duplicate customers",
        sensitive: true,
        requires: ["customer.update"],
      },
      {
        key: "customer.export",
        label: "Export customer data",
        sensitive: true,
        requires: ["customer.view"],
      },
      {
        key: "customer_group.manage",
        label: "Manage customer groups",
        requires: ["customer.view"],
      },
      {
        key: "points.adjust",
        label: "Adjust loyalty points by hand",
        sensitive: true,
        requires: ["customer.view"],
      },
    ],
  },
  {
    key: "credit",
    label: "Credit (baki)",
    audience: "staff",
    permissions: [
      {
        key: "credit.view",
        label: "View credit accounts, ledgers and statements",
        requires: ["customer.view"],
      },
      {
        key: "credit.account.manage",
        label: "Open credit accounts and change their status and terms",
        sensitive: true,
        requires: ["credit.view"],
      },
      {
        key: "credit.limit.update",
        label: "Change credit limits",
        sensitive: true,
        requires: ["credit.view"],
      },
      { key: "credit.collect", label: "Receive customer payments and allocate them to invoices" },
      {
        key: "credit.transfer.verify",
        label: "Verify or reject customers' bank transfer claims for their dues",
        sensitive: true,
        requires: ["credit.view"],
      },
      {
        key: "credit.write_off",
        label: "Write off bad debt",
        sensitive: true,
        requires: ["credit.view"],
      },
    ],
  },
  {
    key: "payments",
    label: "Payments and cash",
    audience: "staff",
    permissions: [
      {
        key: "supplier_payment.view",
        label: "View supplier payments and ledgers",
        requires: ["supplier.view"],
      },
      {
        key: "supplier_payment.create",
        label: "Pay suppliers and allocate payments to bills",
        sensitive: true,
        requires: ["supplier_payment.view"],
      },
      {
        key: "payment_batch.manage",
        label: "Prepare supplier payment batches and import bank return files (PAY-08, PAY-09)",
        requires: ["supplier_payment.create"],
      },
      {
        key: "payment_batch.approve",
        label: "Approve supplier payment batches and export the bank file",
        sensitive: true,
        requires: ["supplier_payment.create"],
      },
      {
        key: "supplier_payment.void",
        label: "Void supplier payments",
        sensitive: true,
        requires: ["supplier_payment.view"],
      },
      { key: "cash_account.view", label: "View tills, safes, bank and MFS accounts" },
      {
        key: "cash_account.manage",
        label: "Create and edit cash accounts",
        sensitive: true,
        requires: ["cash_account.view"],
      },
      {
        key: "cash_transfer.create",
        label: "Transfer between cash accounts and record bank deposits",
        sensitive: true,
        requires: ["cash_account.view"],
      },
      {
        key: "mfs.verify",
        label: "Mark MFS transactions as verified",
        requires: ["cash_account.view"],
      },
      { key: "cheque.manage", label: "Record and update cheques", requires: ["cash_account.view"] },
    ],
  },
  {
    key: "accounting",
    label: "Accounting",
    audience: "staff",
    permissions: [
      { key: "account.view", label: "View the chart of accounts, journals and ledgers" },
      {
        key: "account.manage",
        label: "Edit the chart of accounts",
        sensitive: true,
        requires: ["account.view"],
      },
      {
        key: "journal.create",
        label: "Post manual journal entries",
        sensitive: true,
        requires: ["account.view"],
      },
      { key: "expense.view", label: "View expenses" },
      { key: "expense.create", label: "Record expenses", requires: ["expense.view"] },
      {
        key: "expense.manage",
        label: "Manage expense categories and recurring expenses",
        requires: ["expense.view"],
      },
      {
        key: "drawing.create",
        label: "Record owner drawings and capital injections",
        sensitive: true,
        requires: ["account.view"],
      },
      {
        key: "period_lock.update",
        label: "Set the fiscal year and the period lock date",
        sensitive: true,
        requires: ["account.view"],
      },
    ],
  },
  {
    key: "vat",
    label: "VAT and compliance",
    audience: "staff",
    permissions: [
      { key: "vat.view", label: "View VAT registers and the monthly VAT summary" },
      {
        key: "vat.export",
        label: "Export VAT registers and return files",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat.note.create",
        label: "Issue VAT credit and debit notes",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat.adjust",
        label: "Claim input VAT late and post VAT adjustments",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat_rate.approve_vat",
        label: "Approve product VAT-rate changes as the VAT officer (AUTH-16)",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat_rate.approve_finance",
        label: "Approve product VAT-rate changes as the finance head (AUTH-16)",
        sensitive: true,
        requires: ["vat.view"],
      },
    ],
  },
  {
    key: "compliance",
    label: "Licences, inspections and filings",
    audience: "staff",
    permissions: [
      {
        key: "compliance.view",
        label: "View licences, scales, inspections and the filing calendar",
      },
      {
        key: "compliance.manage",
        label: "Record licences, scales, inspections, renewals and filings",
        sensitive: true,
        requires: ["compliance.view"],
      },
      { key: "legal_hold.view", label: "View legal holds (VAT-21)" },
      {
        key: "legal_hold.manage",
        label: "Place and release legal holds that stop deletion and archiving (VAT-21)",
        sensitive: true,
        requires: ["legal_hold.view"],
      },
      {
        key: "privacy.view",
        label: "View the processing register, breaches and data requests (CUS-09, CUS-14)",
      },
      {
        key: "privacy.manage",
        label: "Keep the processing register and handle breaches and data requests (CUS-09…14)",
        sensitive: true,
        requires: ["privacy.view"],
      },
      { key: "breach.report", label: "Report a suspected personal-data breach (CUS-14)" },
    ],
  },
  {
    key: "cold_chain",
    label: "Cold chain",
    audience: "staff",
    permissions: [
      {
        key: "cold_chain.view",
        label: "View chillers, freezers, temperature logs and deviations",
      },
      {
        key: "cold_chain.log",
        label: "Record temperatures and delivery cool-box checks",
        requires: ["cold_chain.view"],
      },
      {
        key: "cold_chain.manage",
        label: "Register cold units, set their ranges and resolve deviations",
        requires: ["cold_chain.view"],
      },
    ],
  },
  {
    key: "pharmacy",
    label: "Pharmacy",
    audience: "staff",
    permissions: [
      {
        key: "pharmacy.view",
        label: "View prescriptions, the dispensing register and the pharmacy status",
      },
      {
        key: "pharmacy.dispense",
        label: "Record prescriptions and sell prescription-only medicines (pharmacist)",
        sensitive: true,
        requires: ["pharmacy.view"],
      },
    ],
  },
  {
    key: "production",
    label: "In-house production",
    audience: "staff",
    permissions: [
      {
        key: "production.view",
        label: "View recipes, production orders, the production sheet and labels",
      },
      {
        key: "production.run",
        label: "Plan, start, complete and cancel production orders",
        requires: ["production.view"],
      },
      {
        key: "production.manage",
        label: "Create, revise and retire recipes",
        requires: ["production.view"],
      },
    ],
  },
  {
    key: "reports",
    label: "Reports",
    audience: "staff",
    permissions: [
      { key: "dashboard.view", label: "View the dashboard" },
      { key: "notification.view", label: "See notifications and the approval inbox" },
      { key: "report.sales", label: "Sales reports" },
      { key: "report.stock", label: "Stock reports" },
      { key: "report.purchase", label: "Purchase reports" },
      { key: "report.cashier", label: "Cashier and shift reports" },
      {
        key: "report.accounting",
        label: "Accounting reports: trial balance, profit and loss, balance sheet",
        sensitive: true,
      },
      {
        key: "report.profit",
        label: "Gross profit and margin reports",
        sensitive: true,
        requires: ["cost.view"],
      },
      { key: "report.export", label: "Export and print reports" },
    ],
  },
  {
    key: "warehouse",
    label: "Warehouse and distribution",
    audience: "staff",
    permissions: [
      {
        key: "warehouse.view",
        label: "View bins, bin stock and warehouse tasks",
        requires: ["stock.view"],
      },
      {
        key: "bin.manage",
        label: "Set up bins and their labels and capacity",
        requires: ["warehouse.view"],
      },
      {
        key: "putaway.perform",
        label: "Put received goods away into bins",
        requires: ["warehouse.view"],
      },
      {
        key: "quality.check",
        label: "Check received goods: accept, reject or quarantine",
        requires: ["warehouse.view"],
      },
      {
        key: "quality.release",
        label: "Release goods from quarantine",
        sensitive: true,
        requires: ["quality.check"],
      },
      {
        key: "replenishment.request",
        label: "Request stock from the warehouse",
        requires: ["stock.view"],
      },
      {
        key: "replenishment.approve",
        label: "Approve and allocate branch replenishment",
        requires: ["warehouse.view", "replenishment.request"],
      },
      {
        key: "pick.perform",
        label: "Pick and pack pick lists and waves",
        requires: ["warehouse.view"],
      },
      { key: "wave.manage", label: "Plan pick waves", requires: ["pick.perform"] },
      {
        key: "shipment.dispatch",
        label: "Dispatch shipments: vehicle, driver, gate pass",
        requires: ["warehouse.view", "transfer.view"],
      },
      {
        key: "shipment.receive",
        label: "Receive shipments at a branch and raise discrepancies",
        requires: ["transfer.view"],
      },
      { key: "vehicle.manage", label: "Manage vehicles and drivers", requires: ["warehouse.view"] },
      {
        key: "count_plan.manage",
        label: "Plan bin cycle counts",
        requires: ["warehouse.view", "stock.count"],
      },
      {
        key: "serial.view",
        label: "Look up serial numbers and warranties",
        requires: ["stock.view"],
      },
      {
        key: "serial.manage",
        label: "Record and correct serial numbers",
        requires: ["serial.view"],
      },
    ],
  },
  {
    key: "procurement",
    label: "Procurement and supplier collaboration",
    audience: "staff",
    permissions: [
      {
        key: "requisition.create",
        label: "Raise purchase requisitions",
        requires: ["supplier.view"],
      },
      {
        key: "requisition.approve",
        label: "Approve requisitions and turn them into purchase orders",
        sensitive: true,
        requires: ["requisition.create", "po.create"],
      },
      {
        key: "rfq.manage",
        label: "Send requests for quotation and record quotations",
        requires: ["supplier.view"],
      },
      {
        key: "rfq.award",
        label: "Compare quotations and award",
        sensitive: true,
        requires: ["rfq.manage", "cost.view"],
      },
      {
        key: "price_list.manage",
        label: "Enter supplier price lists",
        requires: ["supplier.view", "cost.view"],
      },
      {
        key: "price_list.approve",
        label: "Approve supplier price lists and cost changes",
        sensitive: true,
        requires: ["price_list.manage"],
      },
      {
        key: "farm.manage",
        label: "Onboard farmers and set the daily benchmark prices (PUR-13)",
        requires: ["supplier.view", "cost.view"],
      },
      {
        key: "farm.collect",
        label: "Receive farm produce at a collection centre, with grading",
        requires: ["supplier.view"],
      },
      {
        key: "farm.payout",
        label: "Pay farmers by mobile wallet",
        sensitive: true,
        requires: ["supplier_payment.create"],
      },
      {
        key: "supplier_terms.manage",
        label: "Set trade terms: discounts, rebates, listing fees, promotional funding",
        sensitive: true,
        requires: ["supplier.view", "cost.view"],
      },
      { key: "rebate.view", label: "View rebate accruals", requires: ["supplier.view"] },
      {
        key: "rebate.settle",
        label: "Settle rebates against purchases",
        sensitive: true,
        requires: ["rebate.view", "supplier_payment.view"],
      },
      {
        key: "claim.manage",
        label: "Raise and track supplier claims",
        requires: ["supplier.view"],
      },
      {
        key: "claim.settle",
        label: "Settle supplier claims and issue debit notes",
        sensitive: true,
        requires: ["claim.manage", "supplier_payment.view"],
      },
      {
        key: "consignment.manage",
        label: "Manage consignment stock and suppliers",
        requires: ["supplier.view", "stock.view"],
      },
      {
        key: "consignment.settle",
        label: "Settle consignment sales with suppliers",
        sensitive: true,
        requires: ["consignment.manage", "supplier_payment.view"],
      },
      {
        key: "supplier_document.manage",
        label: "Keep supplier contracts and documents",
        requires: ["supplier.view"],
      },
      {
        key: "asn.receive",
        label: "Receive goods against advance shipping notices",
        requires: ["grn.create"],
      },
    ],
  },
  {
    key: "finance",
    label: "Finance",
    audience: "staff",
    permissions: [
      {
        key: "landed_cost.manage",
        label: "Allocate freight and other charges to receipts (landed cost)",
        sensitive: true,
        requires: ["grn.view", "cost.view"],
      },
      { key: "asset.view", label: "View the fixed asset register", requires: ["account.view"] },
      {
        key: "asset.manage",
        label: "Add, dispose of and depreciate fixed assets",
        sensitive: true,
        requires: ["asset.view"],
      },
      {
        key: "bank_rec.manage",
        label: "Import bank statements and reconcile",
        sensitive: true,
        requires: ["cash_account.view", "account.view"],
      },
      {
        key: "budget.view",
        label: "View budgets and budget against actual",
        requires: ["account.view"],
      },
      { key: "budget.manage", label: "Set budgets", sensitive: true, requires: ["budget.view"] },
      { key: "cost_centre.manage", label: "Manage cost centres", requires: ["account.view"] },
      {
        key: "consolidation.view",
        label: "Consolidated and inter-branch statements",
        sensitive: true,
        requires: ["report.accounting"],
      },
      {
        key: "petty_cash.manage",
        label: "Run branch petty cash (imprest) and its top-ups",
        requires: ["cash_account.view"],
      },
      { key: "withholding.view", label: "View VDS/TDS withholdings and certificates" },
      {
        key: "withholding.manage",
        label: "Set withholding rules, issue certificates, record deposits",
        sensitive: true,
        requires: ["withholding.view"],
      },
      { key: "loan.view", label: "View loans and their schedules", requires: ["account.view"] },
      {
        key: "loan.manage",
        label: "Record loans, leases and their repayments",
        sensitive: true,
        requires: ["loan.view"],
      },
      {
        key: "year_end.close",
        label: "Close a fiscal year and post audit adjustments",
        sensitive: true,
        requires: ["account.view", "period_lock.update"],
      },
      {
        key: "audit_export.run",
        label: "Export the books for the external auditor",
        sensitive: true,
        requires: ["account.view"],
      },
    ],
  },
  {
    key: "hr",
    label: "People and payroll",
    audience: "staff",
    permissions: [
      { key: "hr.self", label: "Own attendance, leave and payslips (self-service)" },
      { key: "employee.view", label: "View employees (no salaries)" },
      {
        key: "employee.manage",
        label: "Add and edit employees, departments and designations",
        sensitive: true,
        requires: ["employee.view"],
      },
      {
        key: "salary.view",
        label: "See salaries and salary structures",
        sensitive: true,
        requires: ["employee.view"],
      },
      {
        key: "salary.manage",
        label: "Set salary structures",
        sensitive: true,
        requires: ["salary.view"],
      },
      { key: "roster.view", label: "View rosters", requires: ["employee.view"] },
      { key: "roster.manage", label: "Plan rosters", requires: ["roster.view"] },
      { key: "attendance.view", label: "View attendance", requires: ["employee.view"] },
      {
        key: "attendance.approve",
        label: "Correct attendance and approve corrections",
        requires: ["attendance.view"],
      },
      { key: "leave.view", label: "View leave", requires: ["employee.view"] },
      { key: "leave.approve", label: "Approve leave and set holidays", requires: ["leave.view"] },
      {
        key: "payroll.view",
        label: "View payroll runs and payslips",
        sensitive: true,
        requires: ["salary.view"],
      },
      {
        key: "payroll.run",
        label: "Prepare payroll runs, advances and final settlements",
        sensitive: true,
        requires: ["payroll.view"],
      },
      {
        key: "payroll.approve",
        label: "Approve and pay payroll",
        sensitive: true,
        requires: ["payroll.view"],
      },
      {
        key: "hr.case.manage",
        label: "Keep the harassment complaint register",
        sensitive: true,
        requires: ["employee.view"],
      },
    ],
  },
  {
    key: "online",
    label: "Online orders",
    audience: "staff",
    permissions: [
      { key: "order.view", label: "View online orders" },
      {
        key: "order.create",
        label: "Enter phone orders for customers",
        requires: ["order.view"],
      },
      {
        key: "order.manage",
        label: "Confirm, edit and cancel online orders",
        requires: ["order.view"],
      },
      { key: "order.pick", label: "Pick and pack online orders", requires: ["order.view"] },
      {
        key: "order.assign",
        label: "Assign orders to delivery staff",
        requires: ["order.view"],
      },
      {
        key: "order.deliver",
        label: "Deliver assigned orders and record cash on delivery",
        requires: ["order.view"],
      },
      { key: "storefront.manage", label: "Manage storefront banners and featured products" },
      { key: "delivery_zone.manage", label: "Manage delivery zones and slots" },
    ],
  },
  {
    key: "messaging",
    label: "SMS and notifications",
    audience: "staff",
    permissions: [
      { key: "sms.view", label: "View the SMS log and budget" },
      {
        key: "sms.send",
        label: "Send manual and bulk SMS to customers who consented",
        sensitive: true,
        requires: ["sms.view"],
      },
      { key: "sms.template.manage", label: "Edit SMS templates", requires: ["sms.view"] },
      {
        key: "sms.dnc.manage",
        label: "Keep the do-not-call list: add, import and remove numbers (NTF-06)",
        requires: ["sms.view"],
      },
    ],
  },
  // Phase 7 (task 7.1, D-163).
  {
    key: "workflow",
    label: "Approvals and tasks",
    audience: "staff",
    permissions: [
      { key: "approval.view", label: "View approval requests and the approval inbox (WFL-01)" },
      {
        key: "approval_rule.manage",
        label: "Create and edit approval rules, levels and thresholds (WFL-01…03)",
        sensitive: true,
        requires: ["approval.view"],
      },
      {
        key: "delegation.manage",
        label: "Set up and end approval delegations for other users (WFL-04)",
        sensitive: true,
        requires: ["approval.view"],
      },
      { key: "task.view", label: "View tasks, checklists and document comments (WFL-05, 06)" },
      {
        key: "task.manage",
        label: "Create, assign and close tasks and checklists",
        requires: ["task.view"],
      },
      {
        key: "assistant.use",
        label:
          "Ask the staff AI assistant about SOPs, products, tasks and reports, within your own access (AIA-01, 02)",
      },
      {
        key: "assistant.review",
        label: "Read other staff members' assistant conversations (AIA-01)",
        sensitive: true,
        requires: ["assistant.use"],
      },
      {
        key: "sop.manage",
        label: "Write, publish and archive the SOP documents the assistant answers from (AIA-01)",
        requires: ["assistant.use"],
      },
    ],
  },
  {
    key: "crm",
    label: "CRM and marketing",
    audience: "staff",
    permissions: [
      {
        key: "customer_profile.view",
        label: "See the customer 360 view: purchases, orders, tickets, messages and value",
        sensitive: true,
        requires: ["customer.view_details"],
      },
      {
        key: "tier.manage",
        label: "Manage loyalty tiers and their benefits (MKT-01)",
        sensitive: true,
        requires: ["customer.view"],
      },
      {
        key: "segment.view",
        label: "View customer segments and their sizes",
        requires: ["customer.view"],
      },
      {
        key: "segment.manage",
        label: "Build and edit customer segments (MKT-02)",
        requires: ["segment.view"],
      },
      { key: "campaign.view", label: "View campaigns, automations and their results" },
      {
        key: "campaign.manage",
        label: "Create and edit campaigns, automations and targeted coupons (MKT-03, 04)",
        requires: ["campaign.view", "segment.view"],
      },
      {
        key: "campaign.send",
        label: "Launch campaigns and switch automations on",
        sensitive: true,
        requires: ["campaign.manage"],
      },
      {
        key: "referral.manage",
        label: "Run the referral programme (MKT-07)",
        requires: ["customer.view"],
      },
      {
        key: "feedback.view",
        label: "View customer feedback and NPS (MKT-08)",
        requires: ["customer.view"],
      },
      {
        key: "consent.manage",
        label: "Record and withdraw customers' consents by purpose (CUS-07)",
        sensitive: true,
        requires: ["customer.view"],
      },
    ],
  },
  {
    key: "stored_value",
    label: "Gift cards and wallet",
    audience: "staff",
    permissions: [
      { key: "gift_card.view", label: "Look up gift cards, their balances and ledger" },
      {
        key: "gift_card.sell",
        label: "Sell and activate gift cards (MKT-05)",
        requires: ["gift_card.view"],
      },
      {
        key: "gift_card.manage",
        label: "Issue gift-card batches, block cards and correct balances",
        sensitive: true,
        requires: ["gift_card.view"],
      },
      {
        key: "wallet.view",
        label: "View customer wallets and their ledger (MKT-06)",
        requires: ["customer.view"],
      },
      {
        key: "wallet.topup",
        label: "Take money into customer wallets",
        // Like selling a gift card: money comes in at the counter (D-165). Not sensitive, so a
        // system administrator can still reset a cashier's password (docs/06 §3).
        requires: ["wallet.view"],
      },
      {
        key: "wallet.adjust",
        label: "Correct wallet balances by hand",
        sensitive: true,
        requires: ["wallet.view"],
      },
    ],
  },
  {
    key: "integrations",
    label: "Payments, couriers and messaging",
    audience: "staff",
    permissions: [
      {
        key: "payment_gateway.view",
        label: "View online payments, gateway transactions and settlements (INT-01)",
      },
      {
        key: "payment_gateway.refund",
        label: "Refund online payments through the gateway",
        sensitive: true,
        requires: ["payment_gateway.view"],
      },
      {
        key: "payment_gateway.reconcile",
        label: "Reconcile gateway settlements (INT-02)",
        sensitive: true,
        requires: ["payment_gateway.view"],
      },
      {
        key: "payment_gateway.dispute",
        label: "Record, answer and close payment disputes and chargebacks (PAY-11)",
        sensitive: true,
        requires: ["payment_gateway.view"],
      },
      { key: "courier.view", label: "View courier bookings and tracking (INT-03)" },
      {
        key: "courier.book",
        label: "Book couriers, print their labels and cancel bookings",
        requires: ["courier.view"],
      },
      {
        key: "courier.risk.override",
        label: "Book a cash-on-delivery parcel for a high-risk phone number (INT-13)",
        sensitive: true,
        requires: ["courier.book"],
      },
      {
        key: "integration.manage",
        label: "Configure payment, courier, messaging and map providers and their keys",
        sensitive: true,
      },
      {
        key: "message.view",
        label: "View the unified message log: SMS, email, push and WhatsApp (INT-04)",
      },
    ],
  },
  {
    key: "b2b",
    label: "B2B and field sales",
    audience: "staff",
    permissions: [
      {
        key: "business_customer.view",
        label: "View business customers, quotes, sales orders, challans and tax invoices",
      },
      {
        key: "business_customer.manage",
        label: "Create and edit business customers, their buyers and terms (B2B-01)",
        sensitive: true,
        requires: ["business_customer.view"],
      },
      {
        key: "business_price_list.manage",
        label: "Manage B2B price lists (B2B-02)",
        sensitive: true,
        requires: ["business_customer.view"],
      },
      {
        key: "quote.create",
        label: "Prepare quotations for business customers (B2B-03)",
        requires: ["business_customer.view"],
      },
      {
        key: "quote.approve",
        label: "Approve quotations priced below the price list",
        sensitive: true,
        requires: ["business_customer.view"],
      },
      {
        key: "sales_order.manage",
        label: "Create, confirm and cancel B2B sales orders (B2B-04)",
        requires: ["business_customer.view"],
      },
      {
        key: "challan.create",
        label: "Issue delivery challans and tax invoices against sales orders (B2B-05, 06)",
        requires: ["business_customer.view"],
      },
      {
        key: "beat.manage",
        label: "Plan sales beats and assign them to sales reps (B2B-08)",
        requires: ["business_customer.view"],
      },
      {
        key: "field_sales.access",
        label: "Use the field-sales app: own beats, visits, orders and collections (B2B-07)",
      },
    ],
  },
  {
    key: "analytics",
    label: "Analytics and performance",
    audience: "staff",
    permissions: [
      {
        key: "analytics.view",
        label: "Use the analytics workspace and the executive dashboard (BIZ-01, 08)",
      },
      {
        key: "analytics.manage",
        label: "Save shared views and schedule analytics emails (BIZ-02)",
        requires: ["analytics.view"],
      },
      {
        key: "forecast.view",
        label: "View demand forecasts, ABC/XYZ classes and basket affinity (BIZ-03…05)",
      },
      {
        key: "forecast.manage",
        label: "Tune forecasts and record forecast events",
        requires: ["forecast.view"],
      },
      {
        key: "loss_prevention.view",
        label: "View loss-prevention scores and exceptions (BIZ-06)",
        sensitive: true,
      },
      { key: "kpi.view", label: "View scorecards and KPI targets (SRM-06, WMS-12, HRM-09)" },
      { key: "kpi.manage", label: "Set KPI targets (BIZ-10)", requires: ["kpi.view"] },
      {
        key: "commission.view",
        label: "View commission schemes and earnings (HRM-12)",
        sensitive: true,
      },
      {
        key: "commission.manage",
        label: "Define commission schemes",
        sensitive: true,
        requires: ["commission.view"],
      },
    ],
  },
  {
    key: "franchise",
    label: "Investor stores",
    audience: "staff",
    permissions: [
      {
        key: "investor.view",
        label: "See store investors, their agreements, store P&L and accounts (FRN-01, 02)",
        sensitive: true,
      },
      {
        key: "investor.manage",
        label: "Add investors and sign or end store agreements (FRN-01)",
        sensitive: true,
        requires: ["investor.view"],
      },
      {
        key: "investor.charge",
        label: "Charge rent, electricity and maintenance to investors, and cancel charges (FRN-04)",
        sensitive: true,
        requires: ["investor.view"],
      },
      {
        key: "investor.settle",
        label: "Draft, approve, cancel and pay investor profit-share settlements (FRN-03)",
        sensitive: true,
        requires: ["investor.view"],
      },
      {
        key: "investor.portal.manage",
        label: "Add and look after investors' portal sign-ins (FRN-05)",
        sensitive: true,
        requires: ["investor.view"],
      },
    ],
  },
  {
    key: "service",
    label: "Customer service",
    audience: "staff",
    permissions: [
      { key: "ticket.view", label: "View customer service tickets (SVC-01)" },
      {
        key: "ticket.manage",
        label: "Open, assign, resolve and close tickets and take their linked actions (SVC-02, 03)",
        requires: ["ticket.view"],
      },
      {
        key: "recall.manage",
        label: "Run product recalls: block stock and contact buyers (SVC-05)",
        sensitive: true,
        requires: ["product.view"],
      },
      {
        key: "consumer_case.view",
        label: "See consumer-rights (DNCRP) cases against the business (SVC-07)",
      },
      {
        key: "consumer_case.manage",
        label: "Log consumer-rights cases, replies, hearings, decisions and payments (SVC-07)",
        sensitive: true,
        requires: ["consumer_case.view"],
      },
    ],
  },
  {
    key: "platform",
    label: "Platform and devices",
    audience: "staff",
    permissions: [
      { key: "api_key.manage", label: "Issue and revoke API keys (INT-05)", sensitive: true },
      { key: "webhook.manage", label: "Manage outbound webhooks (INT-06)", sensitive: true },
      {
        key: "feature_flag.manage",
        label: "Turn feature flags on and off (OPS-05)",
        sensitive: true,
      },
      {
        key: "platform.impersonate",
        label: "Act as another user for support, recorded in the audit log (OPS-08)",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "esl.manage",
        label: "Manage the electronic shelf label feed (INT-06)",
        requires: ["product.view"],
      },
      {
        key: "planogram.manage",
        label: "Manage planograms and shelf layouts (CAT-17)",
        requires: ["product.view"],
      },
      {
        key: "fiscal_device.manage",
        label: "Register and configure fiscal devices",
        sensitive: true,
      },
      {
        key: "fiscal_device.report",
        label: "Report fiscal signing results (a counter's SDC or a device bridge, VAT-18)",
      },
      {
        key: "label_scale.manage",
        label: "Register label-printing scales and set their PLU details (INT-12)",
        requires: ["product.view"],
      },
      {
        key: "label_scale.sync",
        label: "Pull scale PLU lists and report loads (a scale bridge, INT-12)",
        requires: ["product.view"],
      },
      {
        key: "shelf_camera.view",
        label: "See shelf camera findings and the pilot report (INT-17)",
        requires: ["product.view"],
      },
      {
        key: "shelf_camera.resolve",
        label: "Mark shelf camera findings fixed or dismissed (INT-17)",
        requires: ["shelf_camera.view"],
      },
      {
        key: "shelf_camera.manage",
        label: "Register shelf cameras (INT-17)",
        requires: ["shelf_camera.view"],
      },
      {
        key: "shelf_camera.report",
        label: "Send shelf camera pictures' readings (a camera system, INT-17)",
        requires: ["product.view"],
      },
    ],
  },
  {
    key: "supplier_portal",
    label: "Supplier portal",
    audience: "supplier",
    permissions: [
      {
        key: "supplier_portal.access",
        label: "Use the supplier portal: own orders, receipts, returns, payments and ledger",
      },
      {
        key: "supplier_portal.respond",
        label: "Confirm or decline purchase orders and propose changes",
        requires: ["supplier_portal.access"],
      },
      {
        key: "supplier_portal.asn",
        label: "Send advance shipping notices",
        requires: ["supplier_portal.access"],
      },
      {
        key: "supplier_portal.documents",
        label: "Upload contracts and documents",
        requires: ["supplier_portal.access"],
      },
      {
        key: "supplier_portal.finance",
        label: "See payments, the ledger and statements",
        requires: ["supplier_portal.access"],
      },
      {
        key: "supplier_portal.insights",
        label:
          "See sell-through, near-expiry stock, promotion results, the scorecard and the shared forecast (SUP-11, 12, 15, 18)",
        requires: ["supplier_portal.access"],
      },
      {
        key: "supplier_portal.users",
        label: "Add and manage the supplier's own portal users (AUTH-12)",
        sensitive: true,
        requires: ["supplier_portal.access"],
      },
    ],
  },
  {
    key: "investor_portal",
    label: "Investor portal",
    audience: "investor",
    permissions: [
      {
        key: "investor_portal.access",
        label:
          "Use the investor portal: own stores' gross margin, settlements, charges and account (FRN-05)",
      },
    ],
  },
  {
    key: "store",
    label: "Online store",
    audience: "customer",
    permissions: [
      { key: "store.order", label: "Place and track own online orders" },
      { key: "store.account", label: "Manage own profile, addresses, points and credit statement" },
    ],
  },
  {
    key: "b2b_portal",
    label: "B2B portal",
    audience: "customer",
    permissions: [
      {
        key: "business_portal.access",
        label: "Use the B2B portal: own company's price list, quotes and orders",
      },
      {
        key: "business_portal.order",
        label: "Request quotes and place orders for own company",
        requires: ["business_portal.access"],
      },
      {
        key: "business_portal.finance",
        label: "See own company's invoices, payments and statement",
        requires: ["business_portal.access"],
      },
    ],
  },
] as const satisfies readonly PermissionGroupDefinition[];

export type PermissionGroupKey = (typeof PERMISSION_GROUPS)[number]["key"];
export type Permission = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"];

export interface PermissionInfo {
  readonly key: Permission;
  readonly label: string;
  readonly group: PermissionGroupKey;
  readonly audience: Audience;
  readonly sensitive: boolean;
  readonly requires: readonly Permission[];
}

const INFO = new Map<string, PermissionInfo>();
for (const group of PERMISSION_GROUPS) {
  for (const definition of group.permissions as readonly PermissionDefinition[]) {
    INFO.set(definition.key, {
      key: definition.key as Permission,
      label: definition.label,
      group: group.key,
      audience: group.audience,
      sensitive: definition.sensitive ?? false,
      requires: (definition.requires ?? []) as readonly Permission[],
    });
  }
}

/** Every permission, in catalogue order. */
export const PERMISSIONS: readonly Permission[] = [...INFO.keys()] as Permission[];

export function isPermission(value: string): value is Permission {
  return INFO.has(value);
}

export function permissionInfo(permission: Permission): PermissionInfo {
  const info = INFO.get(permission);
  if (!info) throw new RangeError(`unknown permission: ${permission}`);
  return info;
}

export function permissionsForAudience(audience: Audience): readonly Permission[] {
  return PERMISSIONS.filter((permission) => permissionInfo(permission).audience === audience);
}

export const STAFF_PERMISSIONS = permissionsForAudience("staff");

/**
 * Adds every permission required by the given ones (transitively). Role editors and the API
 * store roles in this closed form so no role can hold "edit" without "view".
 */
export function withRequiredPermissions(permissions: Iterable<Permission>): Set<Permission> {
  const result = new Set<Permission>();
  const pending = [...permissions];
  while (pending.length > 0) {
    const next = pending.pop();
    if (next === undefined || result.has(next)) continue;
    result.add(next);
    pending.push(...permissionInfo(next).requires);
  }
  return result;
}

const OWNER_PERMISSIONS: readonly Permission[] = STAFF_PERMISSIONS;

/** The branch manager's defaults; the area manager starts from the same set. */
const MANAGER_DEFAULTS: readonly Permission[] = [
  "notification.view",
  "business.view",
  "branch.view",
  "terminal.view",
  "settings.view",
  "sync.review",
  "user.view",
  "user.pin.reset",
  "role.view",
  "system.health.view",
  "product.view",
  "product.create",
  "product.update",
  "product.price.update",
  "product.price.approve",
  "product.import",
  "product.export",
  "category.manage",
  "brand.manage",
  "unit.manage",
  "label.print",
  "cost.view",
  "promotion.view",
  "promotion.manage",
  "coupon.manage",
  "supplier.view",
  "supplier.manage",
  "po.view",
  "po.create",
  "po.approve",
  "po.cancel",
  "po.share",
  "grn.view",
  "grn.create",
  "grn.post",
  "purchase_return.view",
  "purchase_return.create",
  "purchase_return.post",
  "stock.view",
  "stock.adjust",
  "stock.adjust.approve",
  "stock.count",
  "stock.count.post",
  "stock.import",
  "stock.move",
  "stock.verify",
  "location.manage",
  "transfer.view",
  "transfer.create",
  "transfer.dispatch",
  "transfer.receive",
  "repack.create",
  "destruction.create",
  "pos.access",
  "pos.discount",
  "drawer.no_sale",
  "shift.operate",
  "shift.view",
  "shift.manage",
  "sale.view",
  "sale.activity.view",
  "sale.review",
  "sale.reprint",
  "sale.void",
  "sale.return",
  "override.discount",
  "override.price",
  "override.void",
  "override.return",
  "override.credit_limit",
  "override.no_sale",
  "customer.view",
  "customer.view_details",
  "customer.create",
  "customer.update",
  "credit.view",
  "credit.account.manage",
  "credit.collect",
  "supplier_payment.view",
  "cash_account.view",
  "cash_transfer.create",
  "mfs.verify",
  "expense.view",
  "expense.create",
  "dashboard.view",
  "report.sales",
  "report.stock",
  "report.purchase",
  "report.cashier",
  "report.export",
  "order.view",
  "order.create",
  "order.manage",
  "order.pick",
  "order.assign",
  "sms.view",
];

/** Default permissions of each seeded system role, before phase-6 additions and closure. */
const BASE_ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  owner: OWNER_PERMISSIONS,
  manager: MANAGER_DEFAULTS,
  cashier: [
    "notification.view",
    "fiscal_device.report",
    "pos.access",
    "pos.discount",
    "shift.operate",
    "sale.reprint",
    "product.view",
    "credit.collect",
    // Find the customer at the counter by phone and register new ones (CUS-01, POS-14).
    "customer.view",
    "customer.create",
  ],
  inventory: [
    "notification.view",
    "product.view",
    "product.create",
    "product.update",
    "product.import",
    "product.export",
    "category.manage",
    "brand.manage",
    "unit.manage",
    "label.print",
    "supplier.view",
    "po.view",
    "grn.view",
    "grn.create",
    "grn.post",
    "purchase_return.view",
    "purchase_return.create",
    "stock.view",
    "stock.adjust",
    "stock.count",
    "transfer.view",
    "transfer.create",
    "transfer.dispatch",
    "transfer.receive",
    "repack.create",
    "report.stock",
  ],
  accountant: [
    "notification.view",
    "business.view",
    "branch.view",
    "product.view",
    "cost.view",
    "supplier.view",
    "po.view",
    "grn.view",
    "purchase_return.view",
    "stock.view",
    "transfer.view",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "shift.view",
    "customer.view",
    "customer.view_details",
    "credit.view",
    "credit.collect",
    "supplier_payment.view",
    "supplier_payment.create",
    "cash_account.view",
    "cash_account.manage",
    "cash_transfer.create",
    "mfs.verify",
    "cheque.manage",
    "account.view",
    "account.manage",
    "journal.create",
    "expense.view",
    "expense.create",
    "expense.manage",
    "vat.view",
    "vat.export",
    "vat.note.create",
    "vat.adjust",
    "dashboard.view",
    "report.sales",
    "report.stock",
    "report.purchase",
    "report.cashier",
    "report.accounting",
    "report.export",
    "farm.payout",
    "payment_batch.manage",
  ],
  delivery: ["order.view", "order.deliver"],
  supervisor: [
    "notification.view",
    "pos.access",
    "pos.discount",
    "drawer.no_sale",
    "shift.operate",
    "shift.view",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "sale.reprint",
    "sale.void",
    "sale.return",
    "override.discount",
    "override.void",
    "override.return",
    "override.no_sale",
    "product.view",
    "label.print",
    "stock.view",
    "stock.count",
    "customer.view",
    "customer.view_details",
    "customer.create",
    "credit.collect",
    "order.view",
  ],
  area_manager: MANAGER_DEFAULTS,
  category_manager: [
    "notification.view",
    "product.view",
    "product.create",
    "product.update",
    "product.price.update",
    "product.import",
    "product.export",
    "category.manage",
    "brand.manage",
    "unit.manage",
    "label.print",
    "promotion.view",
    "promotion.manage",
    "coupon.manage",
    "supplier.view",
    "supplier.manage",
    "po.view",
    "stock.view",
    "dashboard.view",
    "report.sales",
    "report.stock",
    "report.purchase",
    "report.export",
  ],
  picker: ["order.view", "order.pick", "product.view", "stock.view"],
  call_centre_agent: [
    "notification.view",
    "order.view",
    "order.create",
    "customer.view",
    "customer.view_details",
    "customer.create",
    "customer.update",
    "product.view",
    "promotion.view",
  ],
  vat_officer: [
    "notification.view",
    "business.view",
    "branch.view",
    "vat.view",
    "vat.export",
    "vat.note.create",
    "vat.adjust",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "grn.view",
    "purchase_return.view",
    "supplier.view",
    "product.view",
    "dashboard.view",
    "report.sales",
    "report.purchase",
    "report.export",
  ],
  compliance_officer: [
    "notification.view",
    "business.view",
    "branch.view",
    "terminal.view",
    "settings.view",
    "user.view",
    "role.view",
    "audit.view",
    "audit.verify",
    "system.health.view",
    "product.view",
    "stock.view",
    "vat.view",
    "sms.view",
    "report.stock",
  ],
  system_admin: [
    "notification.view",
    "business.view",
    "branch.view",
    "terminal.view",
    "terminal.manage",
    "settings.view",
    "sync.review",
    "user.view",
    "user.create",
    "user.update",
    "user.deactivate",
    "user.password.reset",
    "user.pin.reset",
    "user.sessions.manage",
    "role.view",
    "audit.view",
    "system.health.view",
    "job.view",
    "job.manage",
  ],
  warehouse: [
    "notification.view",
    "branch.view",
    "product.view",
    "label.print",
    "stock.view",
    "stock.move",
    "stock.count",
    "transfer.view",
    "transfer.create",
    "transfer.dispatch",
    "transfer.receive",
    "grn.view",
    "grn.create",
    "warehouse.view",
    "bin.manage",
    "putaway.perform",
    "quality.check",
    "replenishment.request",
    "replenishment.approve",
    "pick.perform",
    "wave.manage",
    "shipment.dispatch",
    "shipment.receive",
    "vehicle.manage",
    "count_plan.manage",
    "serial.view",
    "serial.manage",
    "asn.receive",
    "report.stock",
  ],
  purchaser: [
    "notification.view",
    "dashboard.view",
    "branch.view",
    "product.view",
    "cost.view",
    "stock.view",
    "supplier.view",
    "supplier.manage",
    "supplier.edi.view",
    "po.view",
    "po.create",
    "po.cancel",
    "po.share",
    "grn.view",
    "purchase_return.view",
    "requisition.create",
    "requisition.approve",
    "rfq.manage",
    "rfq.award",
    "price_list.manage",
    "supplier_terms.manage",
    "rebate.view",
    "claim.manage",
    "consignment.manage",
    "supplier_document.manage",
    "report.purchase",
    "report.export",
    "farm.manage",
    "farm.collect",
  ],
  hr: [
    "notification.view",
    "branch.view",
    "user.view",
    "employee.view",
    "employee.manage",
    "salary.view",
    "salary.manage",
    "roster.view",
    "roster.manage",
    "attendance.view",
    "attendance.approve",
    "leave.view",
    "leave.approve",
    "payroll.view",
    "payroll.run",
    "hr.case.manage",
  ],
  auditor: [
    "notification.view",
    "business.view",
    "branch.view",
    "settings.view",
    "audit.view",
    "audit.verify",
    "product.view",
    "cost.view",
    "supplier.view",
    "po.view",
    "grn.view",
    "purchase_return.view",
    "stock.view",
    "transfer.view",
    "sale.view",
    "shift.view",
    "customer.view",
    "credit.view",
    "supplier_payment.view",
    "cash_account.view",
    "account.view",
    "expense.view",
    "vat.view",
    "asset.view",
    "budget.view",
    "withholding.view",
    "loan.view",
    "rebate.view",
    "report.sales",
    "report.stock",
    "report.purchase",
    "report.cashier",
    "report.accounting",
    "report.profit",
    "report.export",
    "consolidation.view",
    "audit_export.run",
  ],
  supplier: [
    "supplier_portal.access",
    "supplier_portal.respond",
    "supplier_portal.asn",
    "supplier_portal.documents",
    "supplier_portal.finance",
    "supplier_portal.insights",
    "supplier_portal.users",
  ],
  supplier_sales: [
    "supplier_portal.access",
    "supplier_portal.respond",
    "supplier_portal.asn",
    "supplier_portal.documents",
    "supplier_portal.insights",
  ],
  supplier_accounts: [
    "supplier_portal.access",
    "supplier_portal.finance",
    "supplier_portal.documents",
  ],
  customer: ["store.order", "store.account"],
  // Phase 7 (task 7.1, D-163).
  marketing: [
    "notification.view",
    "dashboard.view",
    "product.view",
    "customer.view",
    "promotion.view",
    "coupon.manage",
    "storefront.manage",
    "sms.view",
    "message.view",
    "tier.manage",
    "segment.view",
    "segment.manage",
    "campaign.view",
    "campaign.manage",
    "sms.dnc.manage",
    "campaign.send",
    "referral.manage",
    "feedback.view",
    "gift_card.view",
    "gift_card.manage",
    "analytics.view",
    // CFD-09 (D-196): the customer display's ad playlists.
    "display.manage",
  ],
  support: [
    "notification.view",
    "product.view",
    "customer.view",
    "customer.view_details",
    "customer.update",
    "customer_profile.view",
    "consent.manage",
    "sale.view",
    "order.view",
    "order.manage",
    "message.view",
    "feedback.view",
    "gift_card.view",
    "wallet.view",
    "courier.view",
    "payment_gateway.view",
    // Refunds within the support limit (setting, D-163); larger ones go through approval.
    "payment_gateway.refund",
    "ticket.view",
    "ticket.manage",
  ],
  sales_rep: [
    "notification.view",
    "product.view",
    "stock.view",
    "customer.view",
    "credit.view",
    "credit.collect",
    "business_customer.view",
    "quote.create",
    "sales_order.manage",
    "field_sales.access",
  ],
  b2b_buyer: ["business_portal.access", "business_portal.order", "business_portal.finance"],
  investor: ["investor_portal.access"],
};

/**
 * Phase-7 additions to the roles that existed before (task 7.1, D-163). The area manager gets
 * exactly the manager's additions so both keep the same defaults.
 */
const MANAGER_PHASE7: readonly Permission[] = [
  // INT-12 (D-217)
  "label_scale.manage",
  "label_scale.sync",
  // INT-17 (D-218)
  "shelf_camera.view",
  "shelf_camera.resolve",
  "shelf_camera.manage",
  "shelf_camera.report",
  // ADS-01 (D-223): in-store screen players
  "signage.play",
  // ADS-01 (D-224): branches see the ads booked on their screens and store pages.
  "ad_booking.view",
  // CRD-19 (D-201)
  "credit.transfer.verify",
  "customer.loyalty_enrol",
  "promotion_funder.manage",
  "funder_claim.manage",
  "otb.manage",
  // CFD-09 (D-196)
  "display.manage",
  "approval.view",
  "task.view",
  "task.manage",
  "customer_profile.view",
  "segment.view",
  "campaign.view",
  "feedback.view",
  "gift_card.view",
  "gift_card.sell",
  "wallet.view",
  "wallet.topup",
  "payment_gateway.view",
  "courier.view",
  "courier.book",
  "message.view",
  "business_customer.view",
  "quote.create",
  "quote.approve",
  "sales_order.manage",
  "challan.create",
  "beat.manage",
  "analytics.view",
  "forecast.view",
  "loss_prevention.view",
  "kpi.view",
  "ticket.view",
  "ticket.manage",
  // SVC-07 (D-219)
  "consumer_case.view",
  "consumer_case.manage",
];

const PHASE7_ADDITIONS: Partial<Record<Role, readonly Permission[]>> = {
  manager: MANAGER_PHASE7,
  area_manager: MANAGER_PHASE7,
  // POS-23: gift cards and wallet top-ups at the counter.
  // CUS-07 (D-201): loyalty enrolment at the counter.
  cashier: ["gift_card.sell", "wallet.view", "wallet.topup", "task.view", "customer.loyalty_enrol"],
  supervisor: [
    "gift_card.sell",
    "wallet.view",
    "wallet.topup",
    "approval.view",
    "task.view",
    "task.manage",
    "ticket.view",
  ],
  inventory: ["task.view", "forecast.view", "shelf_camera.view", "shelf_camera.resolve"],
  accountant: [
    "approval.view",
    "task.view",
    // AUTH-16 (D-189): the finance head's half of a VAT-rate change.
    "vat_rate.approve_finance",
    // PRC-15 (D-192): funder claims are collected and written off by accounts.
    "promotion.view",
    "funder_claim.manage",
    "funder_claim.write_off",
    // PUR-15 (D-194): accounts keep the open-to-buy budgets.
    "otb.manage",
    "payment_gateway.view",
    "payment_gateway.reconcile",
    // PAY-11 (D-203): accounts answer the acquirer's disputes.
    "payment_gateway.dispute",
    "gift_card.view",
    "wallet.view",
    "business_customer.view",
    "commission.view",
    "analytics.view",
    "kpi.view",
    // FRN-01…04 (D-220): accounts keep the investor stores' books.
    "investor.view",
    "investor.charge",
    "investor.settle",
    // ADS-01 (D-224): accounts see what suppliers booked before billing them.
    "ad_booking.view",
    // ADS-02 (D-225): and bill them.
    "ad_booking.bill",
  ],
  // ADS-01 (D-224): marketing sells and books supplier ads.
  marketing: ["ad_booking.view", "ad_booking.manage"],
  category_manager: [
    // ADS-01 (D-224): the buyer agrees ad spend with suppliers.
    "ad_booking.view",
    "ad_booking.manage",
    "task.view",
    // PUR-15 (D-194): the buyer sets budgets and pushes allocations.
    "otb.manage",
    "allocation.manage",
    "analytics.view",
    "forecast.view",
    "forecast.manage",
    "kpi.view",
    "planogram.manage",
    "esl.manage",
    "label_scale.manage",
    "shelf_camera.view",
    "shelf_camera.manage",
    "recall.manage",
  ],
  call_centre_agent: ["ticket.view", "ticket.manage", "message.view", "feedback.view"],
  vat_officer: ["business_customer.view", "vat_rate.approve_vat"],
  compliance_officer: ["approval.view", "consumer_case.view"],
  system_admin: [
    "api_key.manage",
    "webhook.manage",
    "feature_flag.manage",
    "label_scale.sync",
    "shelf_camera.report",
    "signage.play",
  ],
  warehouse: ["task.view", "courier.view", "courier.book"],
  purchaser: ["approval.view", "task.view", "forecast.view", "kpi.view"],
  hr: ["task.view", "kpi.view", "commission.view"],
  auditor: [
    "approval.view",
    "gift_card.view",
    "wallet.view",
    "payment_gateway.view",
    "business_customer.view",
    "commission.view",
    "analytics.view",
    "consumer_case.view",
    "investor.view",
    "ad_booking.view",
  ],
};

/** Phase-6 additions to the roles that existed before (task 6.1, D-129). */
const PHASE6_ADDITIONS: Partial<Record<Role, readonly Permission[]>> = {
  manager: [
    "breach.report",
    "warehouse.view",
    "replenishment.request",
    "shipment.receive",
    "serial.view",
    "requisition.create",
    "claim.manage",
    "employee.view",
    "roster.view",
    "roster.manage",
    "attendance.view",
    "attendance.approve",
    "leave.view",
    "leave.approve",
    "petty_cash.manage",
    "farm.collect",
    "compliance.view",
    "cold_chain.view",
    "cold_chain.log",
    "cold_chain.manage",
    "production.view",
    "production.run",
    "pharmacy.view",
  ],
  area_manager: [
    "breach.report",
    "warehouse.view",
    "replenishment.request",
    "shipment.receive",
    "serial.view",
    "requisition.create",
    "claim.manage",
    "employee.view",
    "roster.view",
    "roster.manage",
    "attendance.view",
    "attendance.approve",
    "leave.view",
    "leave.approve",
    "petty_cash.manage",
    "farm.collect",
    "compliance.view",
    "cold_chain.view",
    "cold_chain.log",
    "cold_chain.manage",
    "production.view",
    "production.run",
    "pharmacy.view",
  ],
  inventory: [
    "warehouse.view",
    "putaway.perform",
    "quality.check",
    "replenishment.request",
    "shipment.receive",
    "serial.view",
    "serial.manage",
    "asn.receive",
    "requisition.create",
    "cold_chain.view",
    "cold_chain.log",
    "production.view",
    "production.run",
  ],
  accountant: [
    "landed_cost.manage",
    "asset.view",
    "asset.manage",
    "bank_rec.manage",
    "budget.view",
    "budget.manage",
    "cost_centre.manage",
    "petty_cash.manage",
    "withholding.view",
    "withholding.manage",
    "loan.view",
    "loan.manage",
    "rebate.view",
    "claim.manage",
    "consolidation.view",
    "compliance.view",
    "compliance.manage",
    "production.view",
  ],
  vat_officer: ["withholding.view", "compliance.view", "legal_hold.view", "breach.report"],
  compliance_officer: [
    "employee.view",
    "compliance.view",
    "cold_chain.view",
    "pharmacy.view",
    "legal_hold.view",
    "privacy.view",
    "breach.report",
  ],
  supervisor: ["cold_chain.view", "cold_chain.log", "breach.report"],
  warehouse: ["cold_chain.view", "cold_chain.log"],
  auditor: [
    "cold_chain.view",
    "production.view",
    "pharmacy.view",
    "legal_hold.view",
    "privacy.view",
  ],
  category_manager: ["production.view", "production.manage"],
  cashier: ["breach.report"],
  hr: ["breach.report"],
  support: ["breach.report"],
  call_centre_agent: ["breach.report"],
  system_admin: ["breach.report"],
};

/**
 * Default permissions of each seeded system role (docs/01-requirements.md §3). Every staff role
 * has employee self-service (`hr.self`); every set is closed under `requires`.
 */
/**
 * AIA-01, 02 (D-226): staff who may ask the assistant; it only looks up what each of them may
 * open anyway (the fixed delivery and picker roles stay as they are). Managers and HR keep the
 * SOPs; auditors and compliance, both read-only roles, review use.
 */
const ASSISTANT_ROLES: readonly Role[] = [
  "manager",
  "area_manager",
  "cashier",
  "supervisor",
  "inventory",
  "accountant",
  "marketing",
  "category_manager",
  "call_centre_agent",
  "support",
  "sales_rep",
  "warehouse",
  "purchaser",
  "hr",
  "vat_officer",
  "compliance_officer",
  "auditor",
];
const SOP_KEEPERS: readonly Role[] = ["manager", "area_manager", "hr"];
const ASSISTANT_REVIEWERS: readonly Role[] = ["compliance_officer", "auditor"];

function assistantAdditions(role: Role): Permission[] {
  return [
    ...(ASSISTANT_ROLES.includes(role) ? (["assistant.use"] as const) : []),
    ...(SOP_KEEPERS.includes(role) ? (["sop.manage"] as const) : []),
    ...(ASSISTANT_REVIEWERS.includes(role) ? (["assistant.review"] as const) : []),
  ];
}

function completeDefaults(role: Role): readonly Permission[] {
  const base = [
    ...BASE_ROLE_PERMISSIONS[role],
    ...(PHASE6_ADDITIONS[role] ?? []),
    ...(PHASE7_ADDITIONS[role] ?? []),
    ...assistantAdditions(role),
  ];
  if (role === OWNER_ROLE) return base;
  const staff = systemRoleDefinition(role).audience === "staff";
  return [...withRequiredPermissions(staff ? [...base, "hr.self"] : base)];
}

export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  owner: completeDefaults("owner"),
  manager: completeDefaults("manager"),
  cashier: completeDefaults("cashier"),
  inventory: completeDefaults("inventory"),
  accountant: completeDefaults("accountant"),
  delivery: completeDefaults("delivery"),
  supervisor: completeDefaults("supervisor"),
  area_manager: completeDefaults("area_manager"),
  category_manager: completeDefaults("category_manager"),
  picker: completeDefaults("picker"),
  call_centre_agent: completeDefaults("call_centre_agent"),
  vat_officer: completeDefaults("vat_officer"),
  compliance_officer: completeDefaults("compliance_officer"),
  system_admin: completeDefaults("system_admin"),
  warehouse: completeDefaults("warehouse"),
  purchaser: completeDefaults("purchaser"),
  hr: completeDefaults("hr"),
  auditor: completeDefaults("auditor"),
  supplier: completeDefaults("supplier"),
  supplier_sales: completeDefaults("supplier_sales"),
  supplier_accounts: completeDefaults("supplier_accounts"),
  customer: completeDefaults("customer"),
  marketing: completeDefaults("marketing"),
  support: completeDefaults("support"),
  sales_rep: completeDefaults("sales_rep"),
  b2b_buyer: completeDefaults("b2b_buyer"),
  investor: completeDefaults("investor"),
};

/**
 * Permission checks live in the leaf `permission-check.ts` (8.5): a client that only checks grants
 * does not load the catalogue above. Re-exported here so existing imports keep working.
 */
export { can, canAny, type PermissionGrants } from "./permission-check";

/**
 * Effective permissions of a user from their roles. The owner role always holds every staff
 * permission, including permissions added after the role was stored. Unknown strings (for
 * example from a newer API) are ignored rather than trusted.
 */
export function resolvePermissions(
  roles: readonly { readonly key: string; readonly permissions: Iterable<string> }[],
): Set<Permission> {
  const result = new Set<Permission>();
  for (const role of roles) {
    if (role.key === OWNER_ROLE) {
      for (const permission of OWNER_PERMISSIONS) result.add(permission);
      continue;
    }
    for (const permission of role.permissions) {
      if (isPermission(permission)) result.add(permission);
    }
  }
  return result;
}
