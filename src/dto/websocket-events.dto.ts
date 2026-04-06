export class CinemaStatusEventDto {
  cinemaId: string;
  cinemaName: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  timestamp: Date;
}

export class BookingConfirmedEventDto {
  bookingReference: string;
  eventTitle: string;
  ticketsCount: number;
  userEmail: string;
  timestamp: Date;
}
