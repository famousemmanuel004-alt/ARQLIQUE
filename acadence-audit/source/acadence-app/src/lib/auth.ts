import { supabase } from "./supabase";

export async function signInWithEmail(
  email: string,
  password: string,
) {
  const { data, error } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(error.message);
  }
}

export async function getCurrentSession() {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message);
  }

  return session;
}

export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    throw new Error(error.message);
  }

  return user;
}

export function onAuthStateChange(
  callback: (
    event: string,
    session: Awaited<
      ReturnType<typeof getCurrentSession>
    >,
  ) => void,
) {
  return supabase.auth.onAuthStateChange(
    (event, session) => {
      callback(event, session);
    },
  );
}