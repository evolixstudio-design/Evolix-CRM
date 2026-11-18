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
        [array]$Turns
    )

    $filePath = Join-Path $OutputDir $FileName
    Write-Host "Generating $filePath..."

    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.Rate = 0  # Normal conversational speed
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
                "<break time='600ms'/>" +
                "$text" +
                "<break time='800ms'/>" +
                "</speak>"

        $synth.SpeakSsml($ssml)
    }

    $synth.SetOutputToNull()
    $synth.Dispose()

    $fileInfo = Get-Item $filePath
    Write-Host "Created $filePath ($($fileInfo.Length) bytes)"
}

# 1. Hindi / Garments B2B portal discovery call
$hindiTurns = @(
    @{ Speaker = "Founder"; Text = "Namaste Rahul ji, Evolix Studio se Taikhum bol raha hoon. Aapne hamari website par ecommerce portal aur inventory management ke liye enquiry ki thi." },
    @{ Speaker = "Customer"; Text = "Namaste Taikhum bhai. Haan, hamari garments ki wholesale shop hai Surat mein. Humein ek naya B2B portal chahiye jisme customer catalog dekh sakein aur order place kar sakein." },
    @{ Speaker = "Founder"; Text = "Bahut badhiya. Kya aapko online payment gateway aur GST invoice generation ki bhi zaroorat hogi?" },
    @{ Speaker = "Customer"; Text = "Bilkul, Razorpay payment gateway aur automatic GST billing zaroori hai. Hamara budget lagbhag forty-five thousand rupees hai aur agle mahine tak delivery chahiye." },
    @{ Speaker = "Founder"; Text = "Ji theek hai, yeh scope hamare forty-five thousand rupees business package mein cover ho jayega. Main kal sham four PM aapko detailed proposal aur demo link bhej doonga." },
    @{ Speaker = "Customer"; Text = "Theek hai, aap proposal bhejiye, fir hum token amount pay karke kaam shuru karenge. Dhanyavaad." }
)
Create-ConversationWav -FileName "real_hindi_call.wav" -Turns $hindiTurns

# 2. English / Healthcare Clinic Booking discovery call
$englishTurns = @(
    @{ Speaker = "Founder"; Text = "Hello Dr. Mehta, Taikhum from Evolix Studio. Thank you for booking a discovery call regarding clinic automation." },
    @{ Speaker = "Customer"; Text = "Hi Taikhum. Yes, we run two dental clinics in Mumbai. Currently our patient appointments and WhatsApp reminders are managed manually on spreadsheets." },
    @{ Speaker = "Founder"; Text = "Understood. You need an automated booking system integrated with WhatsApp Cloud API reminders and calendar sync." },
    @{ Speaker = "Customer"; Text = "Exactly. We also need patient intake forms and past treatment history tracking. Stated budget is around sixty-five thousand rupees upfront with monthly hosting support." },
    @{ Speaker = "Founder"; Text = "That aligns with our custom healthcare workflow package. We can deliver the MVP within three weeks." },
    @{ Speaker = "Customer"; Text = "Sounds promising. Please send over the technical quote by Thursday. If finalized, we will onboard on Monday." }
)
Create-ConversationWav -FileName "real_english_call.wav" -Turns $englishTurns

# 3. Hinglish / Real Estate Redesign & CRM Lead Webhook
$hinglishTurns = @(
    @{ Speaker = "Founder"; Text = "Hello Vikram, Taikhum here from Evolix. Kaise ho aap? We received your WhatsApp request regarding brand redesign." },
    @{ Speaker = "Customer"; Text = "Hi Taikhum, all good. Haan actually hamara real estate consultancy firm hai. Hamara existing website UI outdated hai and mobile responsiveness poor hai." },
    @{ Speaker = "Founder"; Text = "Got it. So aapko high converting landing page aur modern brand identity chahiye with lead capture form." },
    @{ Speaker = "Customer"; Text = "Sahi pakde hain. Plus hamare agents ke liye CRM lead distribution webhook bhi integrate karna hoga. Hamara total allocated budget around thirty-five thousand rupees hai." },
    @{ Speaker = "Founder"; Text = "Perfect. Hum Next.js and Tailwind use karenge to guarantee sub-second speed score. Follow up meeting Friday eleven AM fix karein?" },
    @{ Speaker = "Customer"; Text = "Done. Friday eleven AM works. Please bring two UI design references along with the contract." }
)
Create-ConversationWav -FileName "real_hinglish_call.wav" -Turns $hinglishTurns

# 4. Noisy call / Low confidence acoustic stress test
$noisyTurns = @(
    @{ Speaker = "Founder"; Text = "Hello... hello? Can you hear me? Voice clear hai aapko?" },
    @{ Speaker = "Customer"; Text = "Haan... road par hoon... traffic bahut hai... humein website banana hai... budget around fifteen... can you hear me?" },
    @{ Speaker = "Founder"; Text = "Aapki aawaaz cut rahi hai sir. Traffic noise bahut zyada hai. Please network area mein aakar call karein ya WhatsApp karein." }
)
Create-ConversationWav -FileName "real_noisy_call_clean.wav" -Turns $noisyTurns

# Add acoustic noise / distortion to real_noisy_call.wav
$cleanNoisyPath = Join-Path $OutputDir "real_noisy_call_clean.wav"
$noisyFinalPath = Join-Path $OutputDir "real_noisy_call.wav"

$bytes = [System.IO.File]::ReadAllBytes($cleanNoisyPath)
# PCM data starts after header at byte 44
$rnd = New-Object System.Random(42)
for ($i = 44; $i -lt $bytes.Length; $i += 2) {
    # 35% probability of acoustic static / noise injection
    if ($rnd.NextDouble() -lt 0.35) {
        $noise = $rnd.Next(-6000, 6000)
        $sample = [BitConverter]::ToInt16($bytes, $i)
        $mixed = [Math]::Max([int][Int16]::MinValue, [Math]::Min([int][Int16]::MaxValue, $sample + $noise))
        $mixedBytes = [BitConverter]::GetBytes([Int16]$mixed)
        $bytes[$i] = $mixedBytes[0]
        $bytes[$i+1] = $mixedBytes[1]
    }
}
[System.IO.File]::WriteAllBytes($noisyFinalPath, $bytes)
Remove-Item $cleanNoisyPath -Force
Write-Host "Created $noisyFinalPath with acoustic noise injection ($((Get-Item $noisyFinalPath).Length) bytes)"

# 5. Longer discovery call / Multi-turn enterprise lead
$longerTurns = @(
    @{ Speaker = "Founder"; Text = "Good afternoon Mr. Singhania, Taikhum from Evolix Studio. Thank you for connecting on this discovery call." },
    @{ Speaker = "Customer"; Text = "Good afternoon Taikhum. As discussed on WhatsApp, we operate three textile manufacturing units in Ahmedabad and need a unified manufacturing resource planning portal." },
    @{ Speaker = "Founder"; Text = "Understood. Could you detail the specific workflows that your team currently struggles with?" },
    @{ Speaker = "Customer"; Text = "Our primary pain points are warehouse inventory tracking across the three factories, raw yarn procurement requisition, and export customs documentation dispatch." },
    @{ Speaker = "Founder"; Text = "Got it. We can design a multi-tenant ERP with centralized inventory management, automated purchase approval hierarchies, and one-click PDF generation for export documents." },
    @{ Speaker = "Customer"; Text = "That sounds comprehensive. We also need strict role-based access control, so factory floor supervisors only view local inventory while plant managers see financial analytics." },
    @{ Speaker = "Founder"; Text = "Absolutely. We enforce granular role-based permissions with audited change logging. What timeline and budget did your management board approve for this initiative?" },
    @{ Speaker = "Customer"; Text = "Our target go-live is within six weeks to align with the fiscal quarter kickoff. We have an allocated budget of one lakh twenty thousand rupees for Phase One delivery." },
    @{ Speaker = "Founder"; Text = "One lakh twenty thousand rupees aligns well with a six-week milestone sprint. We will stage the deployment with bi-weekly demonstrations." },
    @{ Speaker = "Customer"; Text = "Excellent. Please prepare the formal master service agreement and milestone schedule. We will arrange the initial mobilization advance by Wednesday." }
)
Create-ConversationWav -FileName "real_longer_call.wav" -Turns $longerTurns

Write-Host "`nAll 5 real audio recordings generated successfully!"

