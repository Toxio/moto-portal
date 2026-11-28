-- The viewer passes these part IDs to the listing filter.
INSERT INTO bike_parts (id, name, description) VALUES
  ('front-wheel', 'Переднее колесо', 'Передний колёсный диск и шина'),
  ('rear-wheel', 'Заднее колесо', 'Задний колёсный диск и шина'),
  ('brakes', 'Тормоза', 'Тормозные диски, колодки, суппорты и компоненты ABS'),
  ('exhaust', 'Выхлоп', 'Глушитель и выпускной коллектор'),
  ('seat', 'Сиденье', 'Сиденье и обивка'),
  ('handlebar', 'Руль', 'Руль, грипсы и переключатели')
ON CONFLICT (id) DO NOTHING;
