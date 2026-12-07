import { NextRequest, NextResponse } from "next/server";

type PlacePrediction = {
  place_id?: string;
  description?: string;
  types?: string[];
  structured_formatting?: {
    main_text?: string;
  };
};

type PlacesAutocompleteResponse = {
  status?: string;
  predictions?: PlacePrediction[];
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const input = searchParams.get("input");

    if (!input) {
      return NextResponse.json(
        { error: "Input parameter is required" },
        { status: 400 },
      );
    }

    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Places is not configured" },
        { status: 500 },
      );
    }

    const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(input)}&key=${apiKey}&types=establishment|geocode&components=country:us&region=us`;

    const response = await fetch(url);
    const data = (await response.json()) as PlacesAutocompleteResponse;

    if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
      console.error("Google Places API error:", data.status);
      return NextResponse.json({ error: "Places API error" }, { status: 500 });
    }

    const predictions =
      data.predictions?.map((prediction) => ({
        place_id: prediction.place_id,
        description: prediction.description,
        formatted_address:
          prediction.structured_formatting?.main_text || prediction.description,
        types: prediction.types || [],
      })) || [];

    return NextResponse.json({ predictions });
  } catch (error) {
    console.error("Error in places autocomplete:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
