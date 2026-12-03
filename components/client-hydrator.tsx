"use client";
import { useEffect } from "react";
import { useUserStore } from "@/stores/use-user-profile-store";

export interface ClientUserProfile {
  email?: string | null;
  name?: string | null;
  role?: string | null;
  organization?: string | null;
  licenseStart?: string | null;
  licenseEnd?: string | null;
}

interface ClientHydratorProps {
  userProfile: ClientUserProfile | null;
}

export default function ClientHydrator({ userProfile }: ClientHydratorProps) {
  const { setUserData } = useUserStore();

  useEffect(() => {
    if (userProfile) {
      setUserData(
        userProfile.name ?? "",
        userProfile.email ?? "",
        userProfile.role ?? "",
        userProfile.organization ?? "",
        userProfile.licenseStart ?? "",
        userProfile.licenseEnd ?? ""
      );
    }
  }, [userProfile, setUserData]);

  return null;
}
