import { useNavigate } from 'react-router-dom'
import { formatMoney } from '@/lib/money'
import { formatQty } from '@/lib/format'
import { publicImageUrl } from '@/lib/storage'
import { Badge, Button } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { useOptions } from '@/features/_framework/lookup'

export function ProductsPage() {
  const navigate = useNavigate()
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  return (
    <ResourcePage config={{
      key: 'products', title: 'Products', singular: 'Product', from: 'v_product_list', select: '*', search: ['name', 'sku', 'brand'], branchCol: null,
      newLink: '/app/products/new', rowLink: (r) => `/app/products/${r.id as string}`, editPerm: 'products.edit', viewPerm: 'products.view', importEntity: 'products',
      defaultSort: { key: 'name', dir: 'asc' },
      filters: [
        { key: 'category_id', label: 'Category', type: 'select', options: cats.data ?? [] },
        { key: 'is_active', label: 'Active', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] },
        { key: 'tax_class', label: 'Tax class', type: 'select', options: [{ value: 'standard', label: 'Standard' }, { value: 'zero_rated', label: 'Zero-rated' }, { value: 'exempt', label: 'Exempt' }] },
      ],
      columns: [
        { key: 'thumb', header: '', cell: (r) => <img src={publicImageUrl(r.thumb_path as string)} alt="" className="h-9 w-9 rounded object-cover" loading="lazy" /> },
        { key: 'sku', header: 'SKU', sortable: true },
        { key: 'name', header: 'Name', sortable: true, mobile: 'title' },
        { key: 'category_name', header: 'Category', mobile: 'subtitle' },
        { key: 'brand', header: 'Brand', hiddenByDefault: true },
        { key: 'avg_cost', header: 'Avg cost', align: 'right', sortable: true, cell: (r) => formatMoney(String(r.avg_cost ?? 0)), hiddenByDefault: true },
        { key: 'general_price', header: 'General price', align: 'right', cell: (r) => (r.general_price !== null ? formatMoney(String(r.general_price)) : '—'), mobile: 'meta' },
        { key: 'total_on_hand', header: 'On hand (all branches)', align: 'right', cell: (r) => formatQty(r.total_on_hand as number) },
        { key: 'flags', header: '', cell: (r) => <span className="flex gap-1">{r.is_serial_tracked ? <Badge tone="purple">Serial</Badge> : null}{r.tax_class !== 'standard' ? <Badge tone="amber">{String(r.tax_class).replace('_', '-')}</Badge> : null}{!r.is_active ? <Badge tone="red">Inactive</Badge> : null}</span> },
      ],
      toolbar: <><Button variant="outline" onClick={() => navigate('/app/pricing')}>Price lists</Button><Button variant="outline" onClick={() => navigate('/app/import?entity=products')}>Import</Button></>,
    }} />
  )
}
