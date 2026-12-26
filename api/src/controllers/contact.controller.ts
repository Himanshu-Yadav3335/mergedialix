import { sendEnquiry } from '../services/contact.service';
import { asyncHandler } from '../utils/async-handler';

export const submitContact = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store').status(202).json(await sendEnquiry(req.body));
});
