import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1'
import { authenticateUser, forbidden, isActiveMember, isSchedulerCall } from '../_shared/callerAuth.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Запускать проверку может расписание, сервер или вошедший сотрудник с действующим доступом.
  if (!(await isSchedulerCall(req))) {
    const caller = await authenticateUser(req);
    if (!caller) return forbidden(corsHeaders, 401);
    if (!(await isActiveMember(caller.userId))) return forbidden(corsHeaders);
  }

  try {
    console.log('Starting deadline reminder check...')
    
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Call the database function to check deadlines and create notifications
    const { error } = await supabaseClient.rpc('check_request_deadlines')

    if (error) {
      console.error('Error calling check_request_deadlines:', error)
      throw error
    }

    console.log('Deadline reminder check completed successfully')

    return new Response(
      JSON.stringify({ success: true, message: 'Deadline reminders checked' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Error:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    )
  }
})
