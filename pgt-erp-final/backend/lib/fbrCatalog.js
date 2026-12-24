/**
 * Lists taken from PRAL "Technical Specification for DI API" version 1.12
 * (24 July 2025). Sale-type strings follow the sample request body where it
 * disagrees with the scenario table's capitalisation. See TAX_CLASSIFICATION_NOTES.
 */

export const SPEC_VERSION = '1.12';
export const SPEC_URL = 'https://download1.fbr.gov.pk/Docs/20257301172130815TechnicalDocumentationforDIAPIV1.12.pdf';

export const FBR_URLS = {
  sandbox: {
    validate: 'https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata_sb',
    post: 'https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb',
  },
  production: {
    validate: 'https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata',
    post: 'https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata',
  },
};

export const REFERENCE_URLS = {
  provinces: 'https://gw.fbr.gov.pk/pdi/v1/provinces',
  doctype: 'https://gw.fbr.gov.pk/pdi/v1/doctypecode',
  items: 'https://gw.fbr.gov.pk/pdi/v1/itemdesccode',
  uom: 'https://gw.fbr.gov.pk/pdi/v1/uom',
  transtype: 'https://gw.fbr.gov.pk/pdi/v1/transtypecode',
  statl: 'https://gw.fbr.gov.pk/dist/v1/statl',
  regType: 'https://gw.fbr.gov.pk/dist/v1/Get_Reg_Type',
};

/** Title case, matching the postinvoicedata sample ("Sindh"). The provinces
 *  reference sample returns uppercase ("SINDH"). Either may be stored. */
export const PROVINCES = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Islamabad Capital Territory',
  'Gilgit-Baltistan',
  'Azad Jammu and Kashmir',
];

export const INVOICE_TYPES = ['Sale Invoice', 'Debit Note'];

/** Section 9 sale types. SN001's sample body uses a different capitalisation,
 *  so both strings are selectable. */
export const SALE_TYPES = [
  { scenarioId: 'SN001', saleType: 'Goods at standard rate (default)', note: 'Sample JSON spelling. Registered buyers.' },
  { scenarioId: 'SN001', saleType: 'Goods at Standard Rate (default)', note: 'Section 9 table spelling. Confirm in sandbox which one your token accepts.' },
  { scenarioId: 'SN002', saleType: 'Goods at standard rate (default)', note: 'Unregistered buyers. Same sale type as SN001; scenario id differs.' },
  { scenarioId: 'SN005', saleType: 'Goods at Reduced Rate' },
  { scenarioId: 'SN006', saleType: 'Exempt Goods' },
  { scenarioId: 'SN007', saleType: 'Goods at zero-rate' },
  { scenarioId: 'SN008', saleType: '3rd Schedule Goods' },
  { scenarioId: 'SN009', saleType: 'Cotton Ginners' },
  { scenarioId: 'SN010', saleType: 'Telecommunication services' },
  { scenarioId: 'SN011', saleType: 'Toll Manufacturing' },
  { scenarioId: 'SN012', saleType: 'Petroleum Products' },
  { scenarioId: 'SN013', saleType: 'Electricity Supply to Retailers' },
  { scenarioId: 'SN014', saleType: 'Gas to CNG stations' },
  { scenarioId: 'SN015', saleType: 'Mobile Phones' },
  { scenarioId: 'SN016', saleType: 'Processing/ Conversion of Goods' },
  { scenarioId: 'SN017', saleType: 'Goods (FED in ST Mode)' },
  { scenarioId: 'SN018', saleType: 'Services (FED in ST Mode)' },
  { scenarioId: 'SN019', saleType: 'Services' },
  { scenarioId: 'SN020', saleType: 'Electric Vehicle' },
  { scenarioId: 'SN021', saleType: 'Cement /Concrete Block' },
  { scenarioId: 'SN022', saleType: 'Potassium Chlorate' },
  { scenarioId: 'SN023', saleType: 'CNG Sales' },
  { scenarioId: 'SN024', saleType: 'Goods as per SRO.297(I)/2023' },
  { scenarioId: 'SN025', saleType: 'Non-Adjustable Supplies' },
  { scenarioId: 'SN026', saleType: 'Goods at Standard Rate (default)', note: 'Retailer end-consumer. Only if the sales-tax profile is a retailer.' },
  { scenarioId: 'SN027', saleType: '3rd Schedule Goods', note: 'Retailer end-consumer.' },
  { scenarioId: 'SN028', saleType: 'Goods at Reduced Rate', note: 'Retailer end-consumer.' },
];

export const DEFAULT_SALE_TYPE = 'Services';
export const DEFAULT_SCENARIO_ID = 'SN019';
export const DEFAULT_UOM = 'Numbers, pieces, units';

export const UOM_SUGGESTIONS = [
  'Numbers, pieces, units',
  'Bill of lading',
  'KG',
];

/** Brief text for the codes most likely on a freight invoice. Full list is section 7 of v1.12. */
export const SALES_ERROR_HINTS = {
  '0001': 'Seller is not registered for sales tax. Check the NTN on the IRIS profile that issued the token.',
  '0002': 'Buyer NTN/CNIC format is wrong. Use 7 or 9 digits for an NTN, or 13 digits for a CNIC.',
  '0003': 'Invoice type is not valid. Use "Sale Invoice" or "Debit Note".',
  '0005': 'Invoice date must be YYYY-MM-DD.',
  '0010': 'Buyer name is empty.',
  '0012': 'Buyer registration type must be Registered or Unregistered.',
  '0013': 'Sale type is empty or not valid for this token.',
  '0019': 'HS code is empty.',
  '0020': 'Rate is empty.',
  '0021': 'Value excluding sales tax, or quantity, is empty.',
  '0044': 'HS code is empty.',
  '0046': 'Rate does not match the selected sale type.',
  '0052': 'HS code is not valid for the sale type.',
  '0053': 'Buyer registration type is invalid.',
  '0073': 'Sale origination province is empty.',
  '0077': 'SRO / schedule number is required for this sale type.',
  '0078': 'SRO item serial number is required for this sale type.',
  '0080': 'Further tax is required for this sale type.',
  '0099': 'Unit of measure is not valid for this HS code.',
  '0104': 'Sales tax does not match the rate. Check value excluding tax × rate.',
  '0401': 'Seller NTN/CNIC is not 7-digit NTN or 13-digit CNIC, or the token does not belong to that seller.',
  '0402': 'Buyer NTN/CNIC is not 7 or 13 digits, or it is not authorised for this token.',
};

export const TAX_CLASSIFICATION_NOTES = [
  'PGT sells road freight and logistics. Those are services. DI API v1.12 scenario SN019 is "Services rendered or provided" and its sale type is "Services". SN018 is only where federal excise duty is charged in sales-tax mode. Sandbox submissions send scenarioId SN019 unless you change it. Production requests omit scenarioId, as the v1.12 production sample does.',
  'Carriage of goods by road in a province is usually provincial sales tax (PRA in Punjab, SRB in Sindh, KPRA, BRA), not federal sales tax filed through FBR Digital Invoicing. Islamabad services are the FBR case. This company\'s letterhead is Sahiwal (Punjab) and the ERP already charges 15% or 16% GST, which matches provincial service rates more than the federal goods rate. Confirm with your tax advisor, before production is switched on, whether these invoices belong on FBR DI at all.',
  'The 6% or 7% figure on a PGT invoice is income-tax withholding. The DI payload has no income-tax field, so it is not sent. The "deduct 20% from GST" toggle is sent as salesTaxWithheldAtSource. Confirm that this toggle really is sales-tax withholding and not a commercial discount.',
  'Further tax (often 4% on goods supplied to an unregistered person under the Sales Tax Act) is sent as 0. It is not assumed for services. If sandbox returns error 0080, set further tax on the service mapping after your advisor confirms the amount.',
  'The sample request uses sale type "Goods at standard rate (default)". Section 9 of the same PDF writes "Goods at Standard Rate (default)". Both are available in settings. Services use "Services", which matches in both places.',
  'The sample invoice province is "Sindh". The provinces reference API sample returns "PUNJAB" and "SINDH". Use the exact string your token\'s provinces API returns if sandbox rejects the title-case value.',
  'Error 0002 allows a 7 or 9 digit NTN or a 13 digit CNIC. Error 0401 mentions 7 or 13 digits only. The letterhead value B223032 is not a numeric NTN and will be rejected. Enter the numeric NTN or CNIC from the IRIS profile that owns the security token.',
  'Do not use the sandbox sample HS code 0101.2100 for freight. That heading is live horses. The HS/PCT code for this service has to come from your advisor or from the itemdesccode reference API. Submission is blocked until a service mapping has an HS code.',
  'A Version 2 QR code (25×25) holds 20 alphanumeric characters at error correction L. A typical FBR invoice number is about 22 characters (the v1.12 example is 7000007DI1747119701593). The QR is generated from that exact number, printed at 1.0 × 1.0 inch, using version 2 when the number fits and the next version when it does not. The same number is always printed as text beside it.',
  'invoiceRefNo is sent blank on a sale invoice. v1.12 requires it only for a debit note, and then it must be the original FBR invoice number (22 digits for an NTN seller, 28 for a CNIC seller). The local PGT number is not sent in that field.',
  'The FBR line uses the GST base already stored on the trip: client freight plus client halting. Weight-station charges stay off that line because this ERP does not charge GST on them. Sales tax and the 20% withholding are the amounts already stored on the trip, not a second calculation.',
];
