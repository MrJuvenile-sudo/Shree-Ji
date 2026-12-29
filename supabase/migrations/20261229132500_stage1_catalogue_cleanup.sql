-- Stage 1 #9 approved live catalogue cleanup (idempotent)

UPDATE public.products
SET name = 'Radha Rani Hoodie',
    updated_at = NOW()
WHERE id = '5314a7a8-4d0f-43f7-8614-6d4726e2133a'
  AND name = 'Radha Rani Huddie';

UPDATE public.products
SET description = 'Breathable everyday cotton tee dedicated to Radha Rani — soft comfort for temple, college, and daily wear.',
    slug = CASE WHEN slug = 'pure-white-tee-demo' THEN 'radha-rani-white-tee' ELSE slug END,
    updated_at = NOW()
WHERE id = 'c79ce640-d32c-4105-b93e-96879885ca0f'
  AND (
    description ILIKE '%demo product%'
    OR slug = 'pure-white-tee-demo'
  );

DELETE FROM public.categories
WHERE id = '7c2b4c43-bf69-49dc-804b-58e6a20bcf64'
  AND slug = 'topgirls'
  AND NOT EXISTS (
    SELECT 1 FROM public.products p WHERE p.category_id = categories.id
  );
