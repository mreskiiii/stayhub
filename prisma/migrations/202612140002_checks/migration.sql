ALTER TABLE "Room" ADD CONSTRAINT room_rate_and_capacity CHECK ("nightlyRate" BETWEEN 10000 AND 50000000 AND capacity BETWEEN 1 AND 12);
ALTER TABLE "Booking" ADD CONSTRAINT booking_price_and_dates CHECK (
  ("checkOut" - "checkIn") BETWEEN 1 AND 30 AND guests BETWEEN 1 AND 12 AND "nightlyRate" > 0
  AND total = "nightlyRate" * ("checkOut" - "checkIn")
);
ALTER TABLE "Review" ADD CONSTRAINT review_stars CHECK (stars BETWEEN 1 AND 5);
