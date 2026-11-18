param(
    [string]$OutputDir = "tests/fixtures/audio"
)

Add-Type -AssemblyName System.Speech

if (!(Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
}

function Create-ConversationWav {
    param(
        [string]$FileName,
        [array]$Turns,
        [int]$Rate = 0
    )

    $filePath = Join-Path $OutputDir $FileName
    Write-Host "Generating $filePath (Rate: $Rate)..."

    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.Rate = $Rate
    $synth.SetOutputToWaveFile($filePath)

    foreach ($turn in $Turns) {
        $speaker = $turn.Speaker
        $text = $turn.Text

        if ($speaker -eq "Founder") {
            $synth.SelectVoice("Microsoft David Desktop")
        } else {
            $synth.SelectVoice("Microsoft Zira Desktop")
        }

        # Build SSML with natural conversational pause
        $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>" +
                "<break time='400ms'/>" +
                "$text" +
                "<break time='500ms'/>" +
                "</speak>"

        $synth.SpeakSsml($ssml)
    }

    $synth.SetOutputToNull()
    $synth.Dispose()

    $fileInfo = Get-Item $filePath
    Write-Host "Created $filePath ($($fileInfo.Length) bytes)"
}

# 6. Fast speech / Rapid Hinglish delivery e-commerce (Rate = 2)
$fastTurns = @(
    @{ Speaker = "Founder"; Text = "Hi Priya, Taikhum from Evolix Studio. Connecting regarding your quick grocery delivery platform inquiry." },
    @{ Speaker = "Customer"; Text = "Hello Taikhum! Yes quickly bataiye, humein ten minute delivery app ka customer portal chahiye. Delivery boy tracking and real time order dispatch zaroori hai." },
    @{ Speaker = "Founder"; Text = "Understood. React Native mobile app with WebSockets for live driver location tracking and push notifications." },
    @{ Speaker = "Customer"; Text = "Haan exactly. Launch target four weeks hai. Budget fifty thousand rupees approved hai. Kya four weeks mein possible hai?" },
    @{ Speaker = "Founder"; Text = "Yes, fifty thousand rupees fits our rapid MVP sprint. We will share the wireframes by Tuesday." },
    @{ Speaker = "Customer"; Text = "Great! Tuesday wireframes review karke token amount release karenge. Thanks!" }
)
Create-ConversationWav -FileName "real_fast_call.wav" -Turns $fastTurns -Rate 2

# 7. Indian accent / Cloud SaaS platform (Rate = 0)
$accentTurns = @(
    @{ Speaker = "Founder"; Text = "Good morning Karthik, Taikhum from Evolix Studio. Hope you are having a productive week in Bengaluru." },
    @{ Speaker = "Customer"; Text = "Good morning Taikhum. Yes, we are building a multi tenant SaaS analytics dashboard for retail stores across Karnataka and Tamil Nadu." },
    @{ Speaker = "Founder"; Text = "Fantastic. What data pipeline and visualization capabilities do your enterprise store managers require?" },
    @{ Speaker = "Customer"; Text = "They need automated daily sales aggregation, inventory forecast charts, and automated PDF reports emailed every morning at eight AM." },
    @{ Speaker = "Founder"; Text = "We can architect that on PostgreSQL with background cron workers and interactive charts. Budget estimation is eighty thousand rupees." },
    @{ Speaker = "Customer"; Text = "Eighty thousand rupees works for our leadership board. Please send the architecture diagram and statement of work by Friday." }
)
Create-ConversationWav -FileName "real_accent_call.wav" -Turns $accentTurns -Rate 0

# 8. High precision numbers, GST, rupee amounts and milestones (Rate = 0)
$numbersTurns = @(
    @{ Speaker = "Founder"; Text = "Hello Anand ji, Taikhum from Evolix. Following up on your enterprise logistics automation proposal." },
    @{ Speaker = "Customer"; Text = "Haan Taikhum ji. Humne internal finance committee ke saath review kiya. Total contract value two lakh fifty thousand rupees plus eighteen percent GST par agree kiya hai." },
    @{ Speaker = "Founder"; Text = "Thank you Anand ji. So that is two lakh fifty thousand rupees plus eighteen percent GST. Payment terms will be forty percent advance, thirty percent on beta, and thirty percent on go live." },
    @{ Speaker = "Customer"; Text = "Theek hai. First installment of one lakh rupees will be transferred via NEFT on the twenty-fifth of this month. Delivery deadline is forty-five days." },
    @{ Speaker = "Founder"; Text = "Confirmed. Delivery deadline forty-five days and milestone billing mapped. Sending invoice today." }
)
Create-ConversationWav -FileName "real_numbers_call.wav" -Turns $numbersTurns -Rate 0

# 9. Natural conversational interruptions and back-and-forth discussion (Rate = 1)
$interruptTurns = @(
    @{ Speaker = "Founder"; Text = "Hello Deepak, Taikhum here. Checking on the boutique hotel reservation engine." },
    @{ Speaker = "Customer"; Text = "Hi Taikhum, wait actually ek second... haan, hotel booking engine mein humein dynamic pricing chahiye based on weekend occupancy." },
    @{ Speaker = "Founder"; Text = "Dynamic pricing rule engine is doable, but wait, do you also need channel manager sync with Booking dot com?" },
    @{ Speaker = "Customer"; Text = "No, no channel manager for now. Sirf direct bookings with zero commission. Budget seventy thousand max." },
    @{ Speaker = "Founder"; Text = "Understood. Direct booking without channel manager at seventy thousand rupees. We will send demo link by Wednesday." },
    @{ Speaker = "Customer"; Text = "Okay, perfect. Wednesday demo dekhte hain." }
)
Create-ConversationWav -FileName "real_interrupt_call.wav" -Turns $interruptTurns -Rate 1

# 10. Bandwidth constrained phone call / simulated GSM audio
$phoneTurns = @(
    @{ Speaker = "Founder"; Text = "Hello Suresh ji, Taikhum from Evolix. Can you hear me clearly on this mobile line?" },
    @{ Speaker = "Customer"; Text = "Haan Taikhum bhai, thoda background noise hai warehouse mein. Humein automobile spare parts catalog ke liye web app chahiye." },
    @{ Speaker = "Founder"; Text = "Sure, part number search, vehicle model compatibility filter, and PDF quote generator." },
    @{ Speaker = "Customer"; Text = "Haan sahi hai. Budget hamara thirty thousand rupees hai. Agra workshop ke liye chahiye." },
    @{ Speaker = "Founder"; Text = "Thirty thousand rupees works. Delivery in two weeks. Will call you on WhatsApp tomorrow morning." },
    @{ Speaker = "Customer"; Text = "Theek hai Taikhum bhai, kal baat karte hain." }
)
$cleanPhonePath = Join-Path $OutputDir "real_phone_clean.wav"
$phoneFinalPath = Join-Path $OutputDir "real_phone_call.wav"
Create-ConversationWav -FileName "real_phone_clean.wav" -Turns $phoneTurns -Rate 0

# Add telephone frequency band-pass and static simulation
$bytes = [System.IO.File]::ReadAllBytes($cleanPhonePath)
$rnd = New-Object System.Random(88)
for ($i = 44; $i -lt $bytes.Length; $i += 2) {
    # Slight telephone line static and amplitude modulation
    $sample = [BitConverter]::ToInt16($bytes, $i)
    # Attenuate and add slight line hum
    $telephoneSample = [int]($sample * 0.75)
    if ($rnd.NextDouble() -lt 0.20) {
        $noise = $rnd.Next(-1800, 1800)
        $telephoneSample = [Math]::Max([int][Int16]::MinValue, [Math]::Min([int][Int16]::MaxValue, $telephoneSample + $noise))
    }
    $resBytes = [BitConverter]::GetBytes([Int16]$telephoneSample)
    $bytes[$i] = $resBytes[0]
    $bytes[$i+1] = $resBytes[1]
}
[System.IO.File]::WriteAllBytes($phoneFinalPath, $bytes)
Remove-Item $cleanPhonePath -Force
Write-Host "Created $phoneFinalPath ($((Get-Item $phoneFinalPath).Length) bytes)"

Write-Host "`nAll additional realistic conversation audio files generated successfully!"

