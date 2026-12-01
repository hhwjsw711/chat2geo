"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Search } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import useZoomRequestStore from "../stores/use-map-zoom-request-store";
import useToastMessageStore from "@/stores/use-toast-message-store";

interface GeocodeResponse {
  results: { geometry: any }[];
  error?: string;
}

export default function AddressSearch() {
  const [address, setAddress] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { setToastMessage } = useToastMessageStore();

  const setZoomToAddressRequest = useZoomRequestStore(
    (state) => state.setZoomToAddressRequest
  );

  useEffect(() => {
    if (error) {
      setToastMessage(error, "error");
    }
  }, [error, setToastMessage]);

  // Accept an optional address override parameter.
  const handleGeocode = async (addressOverride?: string) => {
    const queryAddress = addressOverride || address;
    if (!queryAddress) return;

    try {
      setLoading(true);
      const response = await fetch("/api/services/google-maps/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: queryAddress }),
      });

      const data: GeocodeResponse = await response.json();

      if (response.ok && data.results && data.results[0]) {
        setError(null);
        setZoomToAddressRequest(data.results[0].geometry.location);
        setOpen(false);
      } else {
        setError(data.error || "Failed to geocode address.");
      }
    } catch (err) {
      setError("An error occurred while fetching the geocode.");
    }
    setLoading(false);
    setAddress("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="bg-background rounded-xl [&_svg]:size-5"
            >
              <Search className="text-foreground" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Search Address</TooltipContent>
      </Tooltip>
      <PopoverContent className="w-80">
        <div className="relative">
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleGeocode();
              }
            }}
            placeholder="Enter an address"
            className="w-full pl-10"
          />
          <Button
            onClick={() => handleGeocode()}
            variant="ghost"
            className="absolute inset-y-0 left-0 flex items-center px-2"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-foreground" />
            ) : (
              <Search className="w-4 h-4 text-foreground" />
            )}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
