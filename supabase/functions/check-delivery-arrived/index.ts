import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1'
import { isServiceCall } from '../_shared/callerAuth.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Проверка прибытия создаёт уведомления сотрудникам всех организаций,
  // поэтому запускать её может только сервер (service-role), а не посетитель.
  if (!isServiceCall(req)) {
    return new Response(JSON.stringify({ error: 'forbidden' }), {
      status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  try {
    console.log('Starting delivery arrival check...')
    
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Call the database function to check delivery dates and create notifications
    const { error } = await supabaseClient.rpc('check_delivery_arrived')

    if (error) {
      console.error('Error calling check_delivery_arrived:', error)
      throw error
    }

    console.log('Delivery arrival check completed successfully')

    return new Response(
      JSON.stringify({ success: true, message: 'Delivery arrivals checked and notifications sent' }),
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
