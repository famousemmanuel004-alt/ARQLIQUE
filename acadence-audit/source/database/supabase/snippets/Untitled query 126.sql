create policy "Enable insert for users based on user_id"
on "public"."tasks"
for insert with check (
  (select auth.id()) = id
);