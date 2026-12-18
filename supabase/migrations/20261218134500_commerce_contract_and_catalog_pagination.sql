-- Close reviewed commerce contract gaps without rewriting applied migration history.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Do not silently rewrite historical orders if any were created with the retired status.
do $precondition$
begin
  if exists (select 1 from public.trx_orders where status = 'delivered') then
    raise exception 'LEGACY_DELIVERED_ORDERS_REQUIRE_EXPLICIT_RECONCILIATION';
  end if;
end
$precondition$;

-- The approved order lifecycle does not include "delivered".
alter table public.trx_orders
  drop constraint if exists trx_orders_status_check;
alter table public.trx_orders
  add constraint trx_orders_status_check
  check (status in ('pending','confirmed','processing','shipped','completed','cancelled'));

-- Catalog grouping and filtering now happen in PostgreSQL before pagination.
create index if not exists trx_products_item_group_id_idx
  on public.trx_products (item_group_id);
create index if not exists trx_products_type_group_idx
  on public.trx_products (product_type, item_group_id);
create index if not exists trx_products_brand_group_idx
  on public.trx_products (brand, item_group_id);

create or replace function public.trx_list_products(
  p_type text default null,
  p_brand text default null,
  p_color text default null,
  p_size text default null,
  p_search text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_sort text default 'title_asc',
  p_page integer default 1,
  p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_page is null or p_page < 1 or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception using errcode = '22023', message = 'INVALID_PAGINATION';
  end if;
  if p_sort not in ('title_asc','title_desc','price_asc','price_desc','newest') then
    raise exception using errcode = '22023', message = 'INVALID_SORT';
  end if;
  if p_min_price is not null and p_min_price < 0
     or p_max_price is not null and p_max_price < 0
     or p_min_price is not null and p_max_price is not null and p_min_price > p_max_price then
    raise exception using errcode = '22023', message = 'INVALID_PRICE_RANGE';
  end if;

  return (
    with parsed as (
      select
        p.*,
        coalesce(
          case
            when p.sale_price is not null
              and regexp_replace(p.sale_price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
            then regexp_replace(p.sale_price, '[^0-9.-]', '', 'g')::numeric
            else null
          end,
          case
            when p.price is not null
              and regexp_replace(p.price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
            then regexp_replace(p.price, '[^0-9.-]', '', 'g')::numeric
            else null
          end
        ) as effective_price,
        case
          when p.price is not null and regexp_replace(p.price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.price, '[^0-9.-]', '', 'g')::numeric else null
        end as price_value,
        case
          when p.sale_price is not null and regexp_replace(p.sale_price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.sale_price, '[^0-9.-]', '', 'g')::numeric else null
        end as sale_price_value
      from public.trx_products p
      where (p_type is null or p.product_type = p_type)
        and (p_brand is null or p.brand ilike p_brand)
        and (p_color is null or coalesce(p.color, '') ilike p_color)
        and (p_size is null or coalesce(p.size, '') ilike p_size)
        and (p_search is null or p.title ilike '%' || p_search || '%'
          or coalesce(p.description, '') ilike '%' || p_search || '%'
          or p.brand ilike '%' || p_search || '%')
    ),
    filtered as (
      select * from parsed
      where (p_min_price is null or effective_price >= p_min_price)
        and (p_max_price is null or effective_price <= p_max_price)
    ),
    grouped as (
      select
        item_group_id,
        (array_agg(title order by id))[1] as title,
        (array_agg(description order by id))[1] as description,
        (array_agg(rich_text_description order by id))[1] as rich_text_description,
        (array_agg(brand order by id))[1] as brand,
        (array_agg(product_type order by id))[1] as product_type,
        (array_agg(google_product_category order by id))[1] as google_product_category,
        (array_agg(availability order by id))[1] as availability,
        (array_agg(condition order by id))[1] as condition,
        (array_agg(link order by id))[1] as link,
        max(created_at) as created_at,
        max(updated_at) as updated_at,
        min(effective_price) as sort_price,
        jsonb_agg(jsonb_build_object(
          'id', id,
          'color', color,
          'image_link', image_link,
          'additional_image_link', coalesce(additional_image_link, '[]'::jsonb),
          'size', size,
          'price', price_value,
          'sale_price', sale_price_value,
          'quantity_to_sell_on_facebook', quantity_to_sell_on_facebook
        ) order by id) as variants
      from filtered
      group by item_group_id
    ),
    page_rows as (
      select *
      from grouped
      order by
        case when p_sort = 'title_asc' then lower(title) end asc,
        case when p_sort = 'title_desc' then lower(title) end desc,
        case when p_sort = 'price_asc' then sort_price end asc nulls last,
        case when p_sort = 'price_desc' then sort_price end desc nulls last,
        case when p_sort = 'newest' then created_at end desc,
        item_group_id asc
      limit p_limit offset ((p_page - 1) * p_limit)
    )
    select jsonb_build_object(
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item_group_id,
          'title', title,
          'description', description,
          'rich_text_description', rich_text_description,
          'brand', brand,
          'product_type', product_type,
          'google_product_category', google_product_category,
          'availability', availability,
          'condition', condition,
          'link', link,
          'created_at', created_at,
          'updated_at', updated_at,
          'variants', variants
        ) order by
          case when p_sort = 'title_asc' then lower(title) end asc,
          case when p_sort = 'title_desc' then lower(title) end desc,
          case when p_sort = 'price_asc' then sort_price end asc nulls last,
          case when p_sort = 'price_desc' then sort_price end desc nulls last,
          case when p_sort = 'newest' then created_at end desc,
          item_group_id asc
        ) from page_rows
      ), '[]'::jsonb),
      'total', (select count(*) from grouped),
      'source_rows', (select count(*) from filtered)
    )
  );
end;
$function$;

revoke all on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to service_role;

notify pgrst, 'reload schema';
commit;

            then regexp_replace(p.sale_price, '[^0-9.-]', '', 'g')::numeric else null end,
          case when p.price is not null and regexp_replace(p.price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?
        case when p.price is not null and regexp_replace(p.price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.price, '[^0-9.-]', '', 'g')::numeric else null end as price_value,
        case when p.sale_price is not null and regexp_replace(p.sale_price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.sale_price, '[^0-9.-]', '', 'g')::numeric else null end as sale_price_value
      from public.trx_products p
      where (p_type is null or p.product_type = p_type)
        and (p_brand is null or p.brand ilike p_brand)
        and (p_color is null or coalesce(p.color, '') ilike p_color)
        and (p_size is null or coalesce(p.size, '') ilike p_size)
        and (p_search is null or p.title ilike '%' || p_search || '%'
          or coalesce(p.description, '') ilike '%' || p_search || '%'
          or p.brand ilike '%' || p_search || '%')
    ),
    filtered as (
      select * from parsed
      where (p_min_price is null or effective_price >= p_min_price)
        and (p_max_price is null or effective_price <= p_max_price)
    ),
    grouped as (
      select
        item_group_id,
        (array_agg(title order by id))[1] as title,
        (array_agg(description order by id))[1] as description,
        (array_agg(rich_text_description order by id))[1] as rich_text_description,
        (array_agg(brand order by id))[1] as brand,
        (array_agg(product_type order by id))[1] as product_type,
        (array_agg(google_product_category order by id))[1] as google_product_category,
        (array_agg(availability order by id))[1] as availability,
        (array_agg(condition order by id))[1] as condition,
        (array_agg(link order by id))[1] as link,
        max(created_at) as created_at,
        max(updated_at) as updated_at,
        min(effective_price) as sort_price,
        jsonb_agg(jsonb_build_object(
          'id', id,
          'color', color,
          'image_link', image_link,
          'additional_image_link', coalesce(additional_image_link, '[]'::jsonb),
          'size', size,
          'price', price_value,
          'sale_price', sale_price_value,
          'quantity_to_sell_on_facebook', quantity_to_sell_on_facebook
        ) order by id) as variants
      from filtered
      group by item_group_id
    ),
    page_rows as (
      select *
      from grouped
      order by
        case when p_sort = 'title_asc' then lower(title) end asc,
        case when p_sort = 'title_desc' then lower(title) end desc,
        case when p_sort = 'price_asc' then sort_price end asc nulls last,
        case when p_sort = 'price_desc' then sort_price end desc nulls last,
        case when p_sort = 'newest' then created_at end desc,
        item_group_id asc
      limit p_limit offset ((p_page - 1) * p_limit)
    )
    select jsonb_build_object(
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item_group_id,
          'title', title,
          'description', description,
          'rich_text_description', rich_text_description,
          'brand', brand,
          'product_type', product_type,
          'google_product_category', google_product_category,
          'availability', availability,
          'condition', condition,
          'link', link,
          'created_at', created_at,
          'updated_at', updated_at,
          'variants', variants
        ) order by
          case when p_sort = 'title_asc' then lower(title) end asc,
          case when p_sort = 'title_desc' then lower(title) end desc,
          case when p_sort = 'price_asc' then sort_price end asc nulls last,
          case when p_sort = 'price_desc' then sort_price end desc nulls last,
          case when p_sort = 'newest' then created_at end desc,
          item_group_id asc
        ) from page_rows
      ), '[]'::jsonb),
      'total', (select count(*) from grouped),
      'source_rows', (select count(*) from filtered)
    )
  );
end;
$function$;

revoke all on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to service_role;

notify pgrst, 'reload schema';
commit;

            then regexp_replace(p.price, '[^0-9.-]', '', 'g')::numeric else null end
        ) as effective_price,
        case when p.price is not null and regexp_replace(p.price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.price, '[^0-9.-]', '', 'g')::numeric else null end as price_value,
        case when p.sale_price is not null and regexp_replace(p.sale_price, '[^0-9.-]', '', 'g') ~ '^[0-9]+([.][0-9]+)?$'
          then regexp_replace(p.sale_price, '[^0-9.-]', '', 'g')::numeric else null end as sale_price_value
      from public.trx_products p
      where (p_type is null or p.product_type = p_type)
        and (p_brand is null or p.brand ilike p_brand)
        and (p_color is null or coalesce(p.color, '') ilike p_color)
        and (p_size is null or coalesce(p.size, '') ilike p_size)
        and (p_search is null or p.title ilike '%' || p_search || '%'
          or coalesce(p.description, '') ilike '%' || p_search || '%'
          or p.brand ilike '%' || p_search || '%')
    ),
    filtered as (
      select * from parsed
      where (p_min_price is null or effective_price >= p_min_price)
        and (p_max_price is null or effective_price <= p_max_price)
    ),
    grouped as (
      select
        item_group_id,
        (array_agg(title order by id))[1] as title,
        (array_agg(description order by id))[1] as description,
        (array_agg(rich_text_description order by id))[1] as rich_text_description,
        (array_agg(brand order by id))[1] as brand,
        (array_agg(product_type order by id))[1] as product_type,
        (array_agg(google_product_category order by id))[1] as google_product_category,
        (array_agg(availability order by id))[1] as availability,
        (array_agg(condition order by id))[1] as condition,
        (array_agg(link order by id))[1] as link,
        max(created_at) as created_at,
        max(updated_at) as updated_at,
        min(effective_price) as sort_price,
        jsonb_agg(jsonb_build_object(
          'id', id,
          'color', color,
          'image_link', image_link,
          'additional_image_link', coalesce(additional_image_link, '[]'::jsonb),
          'size', size,
          'price', price_value,
          'sale_price', sale_price_value,
          'quantity_to_sell_on_facebook', quantity_to_sell_on_facebook
        ) order by id) as variants
      from filtered
      group by item_group_id
    ),
    page_rows as (
      select *
      from grouped
      order by
        case when p_sort = 'title_asc' then lower(title) end asc,
        case when p_sort = 'title_desc' then lower(title) end desc,
        case when p_sort = 'price_asc' then sort_price end asc nulls last,
        case when p_sort = 'price_desc' then sort_price end desc nulls last,
        case when p_sort = 'newest' then created_at end desc,
        item_group_id asc
      limit p_limit offset ((p_page - 1) * p_limit)
    )
    select jsonb_build_object(
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item_group_id,
          'title', title,
          'description', description,
          'rich_text_description', rich_text_description,
          'brand', brand,
          'product_type', product_type,
          'google_product_category', google_product_category,
          'availability', availability,
          'condition', condition,
          'link', link,
          'created_at', created_at,
          'updated_at', updated_at,
          'variants', variants
        ) order by
          case when p_sort = 'title_asc' then lower(title) end asc,
          case when p_sort = 'title_desc' then lower(title) end desc,
          case when p_sort = 'price_asc' then sort_price end asc nulls last,
          case when p_sort = 'price_desc' then sort_price end desc nulls last,
          case when p_sort = 'newest' then created_at end desc,
          item_group_id asc
        ) from page_rows
      ), '[]'::jsonb),
      'total', (select count(*) from grouped),
      'source_rows', (select count(*) from filtered)
    )
  );
end;
$function$;

revoke all on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to service_role;

notify pgrst, 'reload schema';
commit;
