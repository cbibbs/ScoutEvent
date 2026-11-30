insert into auth.users (id, email, is_anonymous) values
  (t.id('O'),  'owner@example.test',  false),
  (t.id('O2'), 'owner2@example.test', false),
  (t.id('N'),  'nobody@example.test', false),
  (t.id('A'),  null, true),
  (t.id('B'),  null, true),
  (t.id('C'),  null, true),
  (t.id('X'),  null, true);

insert into public.events (id, organizer_id, name, slug) values
  (t.id('E1'), t.id('O'),  'Event One', 'event-one'),
  (t.id('E2'), t.id('O2'), 'Event Two', 'event-two');

insert into public.photos (id, event_id, storage_path, status, in_slideshow) values
  (t.id('p_pending'),  t.id('E1'), t.id('E1')::text || '/p1.jpg', 'pending',  false),
  (t.id('p_shown'),    t.id('E1'), t.id('E1')::text || '/p2.jpg', 'approved', true),
  (t.id('p_hidden'),   t.id('E1'), t.id('E1')::text || '/p3.jpg', 'approved', false),
  (t.id('p_rejected'), t.id('E1'), t.id('E1')::text || '/p4.jpg', 'rejected', false),
  (t.id('q_pending'),  t.id('E2'), t.id('E2')::text || '/q1.jpg', 'pending',  false),
  (t.id('q_shown'),    t.id('E2'), t.id('E2')::text || '/q2.jpg', 'approved', true);

insert into storage.objects (bucket_id, name) values
  ('photos', t.id('E1')::text || '/p1.jpg'),
  ('photos', t.id('E1')::text || '/orphan.jpg'),
  ('photos', t.id('E2')::text || '/q1.jpg');
